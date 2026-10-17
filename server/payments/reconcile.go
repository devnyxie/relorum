package payments

import (
	"database/sql"
	"math"
	"sort"
	"time"

	"github.com/devnyxie/relorum/merchants"
	"github.com/google/uuid"
)

// statusRank orders series statuses by how protected they are from being
// merged away - a merge always keeps the row with the strongest resolved
// state as canonical, never silently discarding a tracked item's series or
// a user's own categorization.
var statusRank = map[string]int{
	"tracked":     4,
	"categorized": 3,
	"suggested":   2,
	"pending":     1,
	"dismissed":   0,
}

type reconcileMember struct {
	txID         uuid.UUID
	seriesID     uuid.UUID
	fingerprint  string
	currency     string
	direction    string
	amount       float64
	bookingDate  time.Time
	creditorIBAN sql.NullString
	category     sql.NullString
	generic      bool
	// merchantID is bank_transactions.merchant_id - set only for a
	// transaction resolved through the FSQ Places fallback (see
	// fsq.Service.CategorizeWithFallback), never for a seed-pattern
	// merchant (those are resolved from agg.fingerprint via
	// merchantByPattern below, same as AttachTransactionToSeries).
	merchantID uuid.NullUUID
}

type reconcileSeriesInfo struct {
	status    string
	createdAt time.Time
}

type reconcileGroupKey struct{ fingerprint, currency, direction string }

// reconcileUnit is one (fingerprint, currency, direction) identity group,
// further split into amount-compatible members - the actual granularity a
// payment_series row is claimed/created/updated at. clusterByAmount is
// what produces these from a raw identity group.
type reconcileUnit struct {
	key     reconcileGroupKey
	members []reconcileMember
}

// clusterByAmount replicates AttachTransactionToSeries's online amount
// clustering (see amountToleranceRatio) over a full backlog of
// same-identity members already sorted by booking_date, instead of one
// transaction at a time - so reconciling never merges amounts a live sync
// would have kept apart (confirmed against real data: one identity group
// mixed a 1 PLN transfer with a 3455 PLN one before this existed). Cluster
// order is insertion order: the first existing cluster within tolerance of
// a member's amount wins, same as the live path's first-match semantics.
func clusterByAmount(sorted []reconcileMember) [][]reconcileMember {
	type cluster struct {
		mean    float64
		n       int
		members []reconcileMember
	}
	var clusters []*cluster
	for _, m := range sorted {
		var match *cluster
		for _, c := range clusters {
			if c.mean != 0 && math.Abs(m.amount-c.mean)/c.mean <= amountToleranceRatio {
				match = c
				break
			}
		}
		if match == nil {
			clusters = append(clusters, &cluster{mean: m.amount, n: 1, members: []reconcileMember{m}})
			continue
		}
		match.n++
		match.mean += (m.amount - match.mean) / float64(match.n)
		match.members = append(match.members, m)
	}
	out := make([][]reconcileMember, len(clusters))
	for i, c := range clusters {
		out[i] = c.members
	}
	return out
}

// reconcileAggregate is what a unit's members reduce to: everything needed
// to write (or overwrite) one payment_series row.
type reconcileAggregate struct {
	fingerprint     string
	occurrenceCount int
	amountMean      float64
	amountStddev    float64
	firstSeen       time.Time
	lastSeen        time.Time
	avgIntervalDays sql.NullFloat64
	confidence      float64
	repIBAN         sql.NullString
}

func aggregateGroup(groupMembers []reconcileMember) reconcileAggregate {
	n := len(groupMembers)
	var sum float64
	var firstSeen, lastSeen time.Time
	var repIBAN sql.NullString
	ibanAgrees := true
	for i, m := range groupMembers {
		sum += m.amount
		if i == 0 || m.bookingDate.Before(firstSeen) {
			firstSeen = m.bookingDate
		}
		if i == 0 || m.bookingDate.After(lastSeen) {
			lastSeen = m.bookingDate
		}
		if m.creditorIBAN.Valid {
			if !repIBAN.Valid {
				repIBAN = m.creditorIBAN
			} else if repIBAN.String != m.creditorIBAN.String {
				ibanAgrees = false
			}
		}
	}
	mean := sum / float64(n)
	var variance float64
	for _, m := range groupMembers {
		d := m.amount - mean
		variance += d * d
	}
	variance /= float64(n)
	stddev := math.Sqrt(variance)

	var avgIntervalDays sql.NullFloat64
	if n >= 2 {
		spanDays := lastSeen.Sub(firstSeen).Hours() / 24
		avgIntervalDays = sql.NullFloat64{Float64: spanDays / float64(n-1), Valid: true}
	}
	amountCV := 0.0
	if mean != 0 {
		amountCV = stddev / mean
	}
	confidence := seriesConfidence(n, avgIntervalDays.Float64, amountCV, ibanAgrees && repIBAN.Valid)

	return reconcileAggregate{
		fingerprint:     groupMembers[0].fingerprint,
		occurrenceCount: n,
		amountMean:      mean,
		amountStddev:    stddev,
		firstSeen:       firstSeen,
		lastSeen:        lastSeen,
		avgIntervalDays: avgIntervalDays,
		confidence:      confidence,
		repIBAN:         repIBAN,
	}
}

// recomputeStatus applies promotionEligible from a 'pending' baseline -
// used both for a series that was already pending and for a brand-new one
// a split just created. Any stronger existing status (suggested, tracked,
// categorized, dismissed) is the caller's to preserve instead of calling
// this.
func recomputeStatus(members []reconcileMember) string {
	rep := members[len(members)-1]
	category := merchants.Uncategorized
	if rep.category.Valid {
		category = rep.category.String
	}
	charges := make([]chargePoint, len(members))
	for i, m := range members {
		charges[i] = chargePoint{m.bookingDate, math.Abs(m.amount)}
	}
	if promotionEligible(charges, merchants.RecurringEligible(category, rep.generic)) {
		return "suggested"
	}
	return "pending"
}

// ReconcileSeries re-groups a user's payment_series rows by each member
// transaction's *current* fingerprint (see merchants.Fingerprint), then by
// amount within each fingerprint (see clusterByAmount) - never merging
// amounts a live sync would have kept apart - and recomputes every
// affected series' identity, aggregates, and status from its actual
// members. Needed whenever the fingerprinting logic itself changes - a
// change can both merge fragments (several singletons that should have
// been one recurring series, e.g. a per-transaction reference token glued
// onto a merchant name survived old raw-text stripping) and split them
// (one series whose members no longer share an identity, e.g. a
// dictionary-word pattern like "APTEKA" that matches several unrelated
// real pharmacies must not stay merged just because an earlier version
// treated the matched pattern as the fingerprint for every case).
//
// Each resulting (fingerprint, currency, direction, amount-cluster) unit
// claims at most one *existing* series id to reuse - preferring whichever
// already carries the strongest status (tracked over categorized over
// suggested over pending over dismissed), so first-come-first-claimed
// never steals an existing tracked item's series out from under it. A
// unit that finds every series id its members used to share already
// claimed by another unit (a split) gets a brand-new series row instead.
// Once every unit has repointed its members, any old series left with no
// unit's claim on it has zero members remaining and is deleted.
//
// RecategorizeAll calls this once per user, right after it rewrites every
// bank_transactions.fingerprint - so a fingerprinting fix self-heals a
// user's already-synced data the next time they hit "Recategorize",
// without a one-off migration.
func (s *Service) ReconcileSeries(userID uuid.UUID) error {
	tx, err := s.DB.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	// Exclusive over the user's series: two reconciles reading the same
	// starting state would each mint their own replacement series, and the
	// loser's would be left empty forever. Attaches hold this lock shared.
	if _, err := tx.Exec(`SELECT pg_advisory_xact_lock(hashtextextended($1, 0))`, userSeriesLockKey(userID)); err != nil {
		return err
	}

	rows, err := tx.Query(
		`SELECT t.id, t.series_id, t.fingerprint, t.currency, t.credit_debit, t.amount, t.booking_date, t.creditor_iban, t.category, t.category_generic, t.merchant_id
		 FROM bank_transactions t
		 JOIN bank_accounts ba ON ba.id = t.account_id
		 JOIN bank_connections bc ON bc.id = ba.connection_id
		 WHERE bc.user_id = $1 AND t.series_id IS NOT NULL AND t.fingerprint <> ''
		 ORDER BY t.booking_date ASC NULLS LAST`,
		userID,
	)
	if err != nil {
		return err
	}
	var members []reconcileMember
	for rows.Next() {
		var m reconcileMember
		var bookingDate sql.NullTime
		if err := rows.Scan(&m.txID, &m.seriesID, &m.fingerprint, &m.currency, &m.direction, &m.amount, &bookingDate, &m.creditorIBAN, &m.category, &m.generic, &m.merchantID); err != nil {
			rows.Close()
			return err
		}
		if bookingDate.Valid {
			m.bookingDate = bookingDate.Time
		}
		members = append(members, m)
	}
	if err := rows.Err(); err != nil {
		return err
	}
	rows.Close()
	if len(members) == 0 {
		if err := deleteEmptySeries(tx, userID); err != nil {
			return err
		}
		return tx.Commit()
	}

	identityGroups := map[reconcileGroupKey][]reconcileMember{}
	seriesIDsInvolved := map[uuid.UUID]bool{}
	for _, m := range members {
		k := reconcileGroupKey{m.fingerprint, m.currency, m.direction}
		identityGroups[k] = append(identityGroups[k], m)
		seriesIDsInvolved[m.seriesID] = true
	}

	var identityKeys []reconcileGroupKey
	for k := range identityGroups {
		identityKeys = append(identityKeys, k)
	}
	sort.Slice(identityKeys, func(i, j int) bool {
		if identityKeys[i].fingerprint != identityKeys[j].fingerprint {
			return identityKeys[i].fingerprint < identityKeys[j].fingerprint
		}
		if identityKeys[i].currency != identityKeys[j].currency {
			return identityKeys[i].currency < identityKeys[j].currency
		}
		return identityKeys[i].direction < identityKeys[j].direction
	})

	// Each identity group further splits into amount-compatible units
	// (see clusterByAmount) - the real granularity a payment_series row
	// is claimed/created/updated at. Two units can share the same
	// (fingerprint, currency, direction), so they're addressed by index
	// from here on, not by that key.
	var units []reconcileUnit
	for _, k := range identityKeys {
		for _, sub := range clusterByAmount(identityGroups[k]) {
			units = append(units, reconcileUnit{key: k, members: sub})
		}
	}

	seriesInfo := map[uuid.UUID]reconcileSeriesInfo{}
	for id := range seriesIDsInvolved {
		var info reconcileSeriesInfo
		if err := tx.QueryRow(`SELECT status, created_at FROM payment_series WHERE id=$1`, id).
			Scan(&info.status, &info.createdAt); err != nil {
			return err
		}
		seriesInfo[id] = info
	}

	claimed := map[uuid.UUID]bool{}
	protected := map[uuid.UUID]bool{} // referenced by a conflict-skipped unit; never delete
	canonicalFor := make([]uuid.UUID, len(units))
	hasCanonical := make([]bool, len(units))
	skip := make([]bool, len(units))

	// First pass: decide, per unit, which existing series id (if any) it
	// gets to keep. Deterministic unit order (identity groups sorted, then
	// clusterByAmount's stable insertion order within each) makes the
	// claim outcome reproducible across runs given the same data.
	for i, u := range units {
		distinctSeries := map[uuid.UUID]bool{}
		for _, m := range u.members {
			distinctSeries[m.seriesID] = true
		}

		trackedCount := 0
		for id := range distinctSeries {
			if seriesInfo[id].status == "tracked" {
				trackedCount++
			}
		}
		if trackedCount > 1 {
			// Two already-tracked items would collapse into one series -
			// a real conflict for a human to resolve, not something to
			// silently merge away. Leave this unit's members untouched.
			skip[i] = true
			for id := range distinctSeries {
				protected[id] = true
			}
			continue
		}

		var bestID uuid.UUID
		best := -1
		var bestCreated time.Time
		found := false
		for id := range distinctSeries {
			if claimed[id] {
				continue
			}
			info := seriesInfo[id]
			rank := statusRank[info.status]
			if !found || rank > best || (rank == best && info.createdAt.Before(bestCreated)) {
				bestID, best, bestCreated, found = id, rank, info.createdAt, true
			}
		}
		if found {
			canonicalFor[i] = bestID
			hasCanonical[i] = true
			claimed[bestID] = true
		}
		// else: every series id this unit's members used to share was
		// already claimed by an earlier unit (a split) - handled below by
		// minting a fresh series id.
	}

	for i, u := range units {
		if skip[i] {
			continue
		}
		agg := aggregateGroup(u.members)
		rep := u.members[len(u.members)-1]

		// merchant_id must track agg.fingerprint here exactly as it does
		// in AttachTransactionToSeries's own INSERT (see series.go) -
		// reconcile is the one place a canonical row's fingerprint itself
		// can change (a merge or a split), and a stale merchant_id left
		// pointing at the old fingerprint's merchant would be wrong the
		// moment that happens. A seed-pattern merchant resolves straight
		// from agg.fingerprint; an FSQ-sourced merchant has no pattern to
		// key off, so it falls back to the member rows' own cached
		// bank_transactions.merchant_id instead (rep, same representative
		// member already used for other per-unit fields below).
		merchantUUID, merchantOK := s.merchantByPattern[agg.fingerprint]
		merchantID := uuid.NullUUID{UUID: merchantUUID, Valid: merchantOK}
		if !merchantOK && rep.merchantID.Valid {
			merchantID = rep.merchantID
		}

		canonicalID := canonicalFor[i]
		if !hasCanonical[i] {
			newID, err := uuid.NewRandom()
			if err != nil {
				return err
			}
			status := recomputeStatus(u.members)
			if _, err := tx.Exec(
				`INSERT INTO payment_series
				 (id, user_id, fingerprint, direction, currency, amount_mean, amount_stddev,
				  occurrence_count, first_seen, last_seen, avg_interval_days, confidence, status, representative_creditor_iban, merchant_id)
				 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
				newID, userID, agg.fingerprint, u.key.direction, u.key.currency, agg.amountMean, agg.amountStddev,
				agg.occurrenceCount, agg.firstSeen, agg.lastSeen, agg.avgIntervalDays, agg.confidence, status, agg.repIBAN, merchantID,
			); err != nil {
				return err
			}
			canonicalID = newID
		} else {
			// 'pending' and 'suggested' are both auto-derived from
			// occurrence/interval/category, never a user action, so both
			// get recomputed against this unit's actual (possibly now
			// smaller, post-split) membership - only a genuine user
			// decision (tracked/categorized/dismissed) is preserved as-is.
			newStatus := seriesInfo[canonicalID].status
			if newStatus == "pending" || newStatus == "suggested" {
				newStatus = recomputeStatus(u.members)
			}
			if _, err := tx.Exec(
				`UPDATE payment_series SET fingerprint=$1, amount_mean=$2, amount_stddev=$3, occurrence_count=$4,
				 first_seen=$5, last_seen=$6, avg_interval_days=$7, confidence=$8, status=$9,
				 representative_creditor_iban=COALESCE(representative_creditor_iban, $10), merchant_id=$11, updated_at=now()
				 WHERE id=$12`,
				agg.fingerprint, agg.amountMean, agg.amountStddev, agg.occurrenceCount,
				agg.firstSeen, agg.lastSeen, agg.avgIntervalDays, agg.confidence, newStatus, agg.repIBAN, merchantID, canonicalID,
			); err != nil {
				return err
			}
		}

		for _, m := range u.members {
			if m.seriesID == canonicalID {
				continue
			}
			if _, err := tx.Exec(`UPDATE bank_transactions SET series_id=$1 WHERE id=$2`, canonicalID, m.txID); err != nil {
				return err
			}
		}
	}

	for id := range seriesIDsInvolved {
		if claimed[id] || protected[id] {
			continue
		}
		// Every member that used to point here moved to another unit's
		// canonical (existing or newly minted) - nothing references this
		// series any more.
		if _, err := tx.Exec(`DELETE FROM payment_series WHERE id=$1`, id); err != nil {
			return err
		}
	}
	if err := deleteEmptySeries(tx, userID); err != nil {
		return err
	}

	return tx.Commit()
}

func userSeriesLockKey(userID uuid.UUID) string {
	return "payment_series:" + userID.String()
}

// deleteEmptySeries removes series left with no charges (a disconnect
// deletes a bank's transactions but not their series), unless they carry a
// user's decision: tracked, categorized and dismissed series stay, so a
// reconnect lands the same payments back on them.
func deleteEmptySeries(tx *sql.Tx, userID uuid.UUID) error {
	_, err := tx.Exec(
		`DELETE FROM payment_series ps
		 WHERE ps.user_id = $1 AND ps.status IN ('pending', 'suggested')
		   AND NOT EXISTS (SELECT 1 FROM bank_transactions t WHERE t.series_id = ps.id)
		   AND NOT EXISTS (SELECT 1 FROM item_rules r WHERE r.series_id = ps.id)`,
		userID,
	)
	return err
}
