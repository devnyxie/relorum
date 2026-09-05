package payments

import (
	"database/sql"
	"encoding/json"
	"log"
	"strings"

	"github.com/devnyxie/jinsei-loop/auth"
	"github.com/devnyxie/jinsei-loop/merchants"
	"github.com/google/uuid"
	"github.com/labstack/echo/v5"
)

// PaymentSeriesSuggestion is also reused verbatim by items.go's
// GET /items/linkable-payments (via the compatibility type alias in
// server/app_compat.go) - see that file for why items.go, frozen by
// another in-flight refactor, still refers to it unqualified.
type PaymentSeriesSuggestion struct {
	ID              uuid.UUID `json:"id"`
	DisplayName     string    `json:"displayName"`
	Category        string    `json:"category"`
	Currency        string    `json:"currency"`
	AmountMean      float64   `json:"amountMean"`
	AmountVaries    bool      `json:"amountVaries"`
	OccurrenceCount int       `json:"occurrenceCount"`
	FirstSeen       string    `json:"firstSeen"`
	LastSeen        string    `json:"lastSeen"`
	AvgIntervalDays *float64  `json:"avgIntervalDays,omitempty"`
	Confidence      float64   `json:"confidence"`
	Status          string    `json:"status"`
}

// AmountVariesThreshold: a series' amount is shown as "~varies" once its
// coefficient of variation (stddev/mean) crosses this - below it, floating
// -point noise from Welford's incremental update (series.go) shouldn't
// read as a real "this bill isn't fixed-price" signal to the user. Also
// used verbatim by items.go (see PaymentSeriesSuggestion's doc comment).
const AmountVariesThreshold = 0.01

// GetPaymentSeries - GET /payment-series?status=suggested|dismissed|
// categorized|tracked|all - wrapped in requireAuth. Default `suggested`
// is the proactive feed this was built for; `all` returns every
// non-pending series (still excludes `pending` - see "Item-linking
// picker rework" in docs/ideas/pattern-recognizer.md for why a raw,
// unfiltered view would just reintroduce the vending-machine/grocery
// noise the promotion rule exists to keep out). displayName/category are
// resolved from the most recent member transaction's own already-computed
// fields whenever the series itself hasn't been given an override yet
// (see the "Resolution priority chain" in the design doc), so a
// still-`suggested` series shows exactly what the transaction list already
// shows today, not a blank.
func (s *Service) GetPaymentSeries(c *echo.Context) error {
	userID := auth.UserIDFromContext(c)
	status := c.QueryParam("status")
	if status == "" {
		status = "suggested"
	}

	var rows *sql.Rows
	var err error
	if status == "all" {
		rows, err = s.DB.Query(
			`SELECT ps.id, ps.currency, ps.amount_mean, ps.amount_stddev, ps.occurrence_count,
			        ps.first_seen, ps.last_seen, ps.avg_interval_days, ps.confidence, ps.status,
			        ps.resolved_name, ps.resolved_category
			 FROM payment_series_resolved ps
			 WHERE ps.user_id = $1 AND ps.status <> 'pending'
			 ORDER BY ps.confidence DESC`,
			userID,
		)
	} else {
		rows, err = s.DB.Query(
			`SELECT ps.id, ps.currency, ps.amount_mean, ps.amount_stddev, ps.occurrence_count,
			        ps.first_seen, ps.last_seen, ps.avg_interval_days, ps.confidence, ps.status,
			        ps.resolved_name, ps.resolved_category
			 FROM payment_series_resolved ps
			 WHERE ps.user_id = $1 AND ps.status = $2
			 ORDER BY ps.confidence DESC`,
			userID, status,
		)
	}
	if err != nil {
		log.Println("Error querying payment series:", err)
		return c.JSON(500, "internal server error")
	}
	defer rows.Close()

	suggestions := []PaymentSeriesSuggestion{}
	for rows.Next() {
		var sug PaymentSeriesSuggestion
		var amountStddev float64
		var avgIntervalDays sql.NullFloat64
		var firstSeen, lastSeen sql.NullTime
		if err := rows.Scan(&sug.ID, &sug.Currency, &sug.AmountMean, &amountStddev, &sug.OccurrenceCount,
			&firstSeen, &lastSeen, &avgIntervalDays, &sug.Confidence, &sug.Status,
			&sug.DisplayName, &sug.Category); err != nil {
			log.Println("Error scanning payment series:", err)
			continue
		}
		if firstSeen.Valid {
			sug.FirstSeen = firstSeen.Time.Format("2006-01-02")
		}
		if lastSeen.Valid {
			sug.LastSeen = lastSeen.Time.Format("2006-01-02")
		}
		if avgIntervalDays.Valid {
			v := avgIntervalDays.Float64
			sug.AvgIntervalDays = &v
		}
		if sug.AmountMean != 0 {
			sug.AmountVaries = amountStddev/sug.AmountMean > AmountVariesThreshold
		}
		suggestions = append(suggestions, sug)
	}
	return c.JSON(200, suggestions)
}

// paymentSeriesOwned checks the series belongs to userID before any
// mutation - the :id path param alone doesn't prove that.
func (s *Service) paymentSeriesOwned(userID, id uuid.UUID) (bool, error) {
	var owned bool
	err := s.DB.QueryRow(`SELECT EXISTS(SELECT 1 FROM payment_series WHERE id=$1 AND user_id=$2)`, id, userID).Scan(&owned)
	return owned, err
}

// DismissPaymentSeries - POST /payment-series/:id/dismiss - wrapped in
// requireAuth. Sticky: a dismissed series never re-promotes itself as
// more occurrences land (promotionEligible in series.go only fires from
// 'pending'), and dismissal is nothing more than this one status value -
// no separate negative table to keep in sync, see
// docs/ideas/pattern-recognizer.md.
func (s *Service) DismissPaymentSeries(c *echo.Context) error {
	userID := auth.UserIDFromContext(c)
	id, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(400, "invalid payment series id")
	}
	owned, err := s.paymentSeriesOwned(userID, id)
	if err != nil {
		log.Println("Error checking payment series ownership:", err)
		return c.JSON(500, "internal server error")
	}
	if !owned {
		return c.JSON(404, "payment series not found")
	}
	if _, err := s.DB.Exec(`UPDATE payment_series SET status='dismissed', updated_at=now() WHERE id=$1`, id); err != nil {
		log.Println("Error dismissing payment series:", err)
		return c.JSON(500, "internal server error")
	}
	return c.JSON(200, map[string]string{"status": "dismissed"})
}

type categorizePaymentSeriesRequest struct {
	Category  string `json:"category"`
	CleanName string `json:"cleanName"`
}

// CategorizePaymentSeries - POST /payment-series/:id/categorize - wrapped
// in requireAuth. The "just categorize, don't track as an item" action
// from docs/ideas/pattern-recognizer.md: resolves the series itself (so
// GetPaymentSeries stops showing it as an open suggestion) and
// retroactively applies the same category/name to every transaction
// already clustered into it - the "durable per-user record beats one-off
// PATCH /bank/transactions/:id edits for anything recurring" requirement
// carried forward from docs/ideas/payment-rules.md. category_manual=true
// on those rows (same flag a single-transaction manual edit uses) is
// what keeps a later resync/recategorize from reverting them - see
// AttachTransactionToSeries in series.go for how a *future* transaction
// joining this series gets the same treatment.
func (s *Service) CategorizePaymentSeries(c *echo.Context) error {
	userID := auth.UserIDFromContext(c)
	id, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(400, "invalid payment series id")
	}
	owned, err := s.paymentSeriesOwned(userID, id)
	if err != nil {
		log.Println("Error checking payment series ownership:", err)
		return c.JSON(500, "internal server error")
	}
	if !owned {
		return c.JSON(404, "payment series not found")
	}

	var req categorizePaymentSeriesRequest
	body := c.Request().Body
	defer body.Close()
	decoder := json.NewDecoder(body)
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&req); err != nil {
		return c.JSON(400, "invalid JSON body")
	}
	category := strings.TrimSpace(req.Category)
	if !merchants.AllowedEditCategories[category] {
		return c.JSON(400, "invalid category")
	}
	cleanName := sql.NullString{}
	if trimmed := strings.TrimSpace(req.CleanName); trimmed != "" {
		cleanName = sql.NullString{String: trimmed, Valid: true}
	}

	tx, err := s.DB.Begin()
	if err != nil {
		log.Println("Error starting transaction:", err)
		return c.JSON(500, "internal server error")
	}
	defer tx.Rollback()

	if _, err := tx.Exec(
		`UPDATE payment_series SET category=$1, clean_name=$2, status='categorized', updated_at=now() WHERE id=$3`,
		category, cleanName, id,
	); err != nil {
		log.Println("Error categorizing payment series:", err)
		return c.JSON(500, "internal server error")
	}
	if _, err := tx.Exec(
		`UPDATE bank_transactions SET category=$1, category_manual=true,
		 clean_merchant_name = COALESCE($2, clean_merchant_name), clean_merchant_name_manual=true
		 WHERE series_id=$3`,
		category, cleanName, id,
	); err != nil {
		log.Println("Error applying category to series transactions:", err)
		return c.JSON(500, "internal server error")
	}
	if err := tx.Commit(); err != nil {
		log.Println("Error committing categorize transaction:", err)
		return c.JSON(500, "internal server error")
	}

	return c.JSON(200, map[string]string{"status": "categorized"})
}
