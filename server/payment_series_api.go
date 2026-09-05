package main

import (
	"database/sql"
	"encoding/json"
	"log"
	"strings"

	"github.com/google/uuid"
	"github.com/labstack/echo/v5"
)

type paymentSeriesSuggestion struct {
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

// amountVariesThreshold: a series' amount is shown as "~varies" once its
// coefficient of variation (stddev/mean) crosses this - below it, floating
// -point noise from Welford's incremental update (payment_series.go)
// shouldn't read as a real "this bill isn't fixed-price" signal to the
// user.
const amountVariesThreshold = 0.01

// GET /payment-series?status=suggested|dismissed|categorized|tracked|all -
// wrapped in requireAuth. Default `suggested` is the proactive feed this
// was built for; `all` returns every non-pending series (still excludes
// `pending` - see "Item-linking picker rework" in
// docs/ideas/pattern-recognizer.md for why a raw, unfiltered view would
// just reintroduce the vending-machine/grocery noise the promotion rule
// exists to keep out). displayName/category are resolved from the most
// recent member transaction's own already-computed fields whenever the
// series itself hasn't been given an override yet (see the "Resolution
// priority chain" in the design doc), so a still-`suggested` series shows
// exactly what the transaction list already shows today, not a blank.
func (a *App) getPaymentSeries(c *echo.Context) error {
	userID := userIDFromContext(c)
	status := c.QueryParam("status")
	if status == "" {
		status = "suggested"
	}

	var rows *sql.Rows
	var err error
	if status == "all" {
		rows, err = a.DB.Query(
			`SELECT ps.id, ps.currency, ps.amount_mean, ps.amount_stddev, ps.occurrence_count,
			        ps.first_seen, ps.last_seen, ps.avg_interval_days, ps.confidence, ps.status,
			        ps.resolved_name, ps.resolved_category
			 FROM payment_series_resolved ps
			 WHERE ps.user_id = $1 AND ps.status <> 'pending'
			 ORDER BY ps.confidence DESC`,
			userID,
		)
	} else {
		rows, err = a.DB.Query(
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

	suggestions := []paymentSeriesSuggestion{}
	for rows.Next() {
		var s paymentSeriesSuggestion
		var amountStddev float64
		var avgIntervalDays sql.NullFloat64
		var firstSeen, lastSeen sql.NullTime
		if err := rows.Scan(&s.ID, &s.Currency, &s.AmountMean, &amountStddev, &s.OccurrenceCount,
			&firstSeen, &lastSeen, &avgIntervalDays, &s.Confidence, &s.Status,
			&s.DisplayName, &s.Category); err != nil {
			log.Println("Error scanning payment series:", err)
			continue
		}
		if firstSeen.Valid {
			s.FirstSeen = firstSeen.Time.Format("2006-01-02")
		}
		if lastSeen.Valid {
			s.LastSeen = lastSeen.Time.Format("2006-01-02")
		}
		if avgIntervalDays.Valid {
			v := avgIntervalDays.Float64
			s.AvgIntervalDays = &v
		}
		if s.AmountMean != 0 {
			s.AmountVaries = amountStddev/s.AmountMean > amountVariesThreshold
		}
		suggestions = append(suggestions, s)
	}
	return c.JSON(200, suggestions)
}

// paymentSeriesOwned checks the series belongs to userID before any
// mutation - the :id path param alone doesn't prove that.
func (a *App) paymentSeriesOwned(userID, id uuid.UUID) (bool, error) {
	var owned bool
	err := a.DB.QueryRow(`SELECT EXISTS(SELECT 1 FROM payment_series WHERE id=$1 AND user_id=$2)`, id, userID).Scan(&owned)
	return owned, err
}

// POST /payment-series/:id/dismiss - wrapped in requireAuth. Sticky: a
// dismissed series never re-promotes itself as more occurrences land
// (promotionEligible in server/payment_series.go only fires from
// 'pending'), and dismissal is nothing more than this one status value -
// no separate negative table to keep in sync, see
// docs/ideas/pattern-recognizer.md.
func (a *App) dismissPaymentSeries(c *echo.Context) error {
	userID := userIDFromContext(c)
	id, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(400, "invalid payment series id")
	}
	owned, err := a.paymentSeriesOwned(userID, id)
	if err != nil {
		log.Println("Error checking payment series ownership:", err)
		return c.JSON(500, "internal server error")
	}
	if !owned {
		return c.JSON(404, "payment series not found")
	}
	if _, err := a.DB.Exec(`UPDATE payment_series SET status='dismissed', updated_at=now() WHERE id=$1`, id); err != nil {
		log.Println("Error dismissing payment series:", err)
		return c.JSON(500, "internal server error")
	}
	return c.JSON(200, map[string]string{"status": "dismissed"})
}

type categorizePaymentSeriesRequest struct {
	Category  string `json:"category"`
	CleanName string `json:"cleanName"`
}

// POST /payment-series/:id/categorize - wrapped in requireAuth. The
// "just categorize, don't track as an item" action from
// docs/ideas/pattern-recognizer.md: resolves the series itself (so
// GET /payment-series stops showing it as an open suggestion) and
// retroactively applies the same category/name to every transaction
// already clustered into it - the "durable per-user record beats one-off
// PATCH /bank/transactions/:id edits for anything recurring" requirement
// carried forward from docs/ideas/payment-rules.md. category_manual=true
// on those rows (same flag a single-transaction manual edit uses) is
// what keeps a later resync/recategorize from reverting them - see
// attachTransactionToSeries in server/payment_series.go for how a
// *future* transaction joining this series gets the same treatment.
func (a *App) categorizePaymentSeries(c *echo.Context) error {
	userID := userIDFromContext(c)
	id, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(400, "invalid payment series id")
	}
	owned, err := a.paymentSeriesOwned(userID, id)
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
	if !allowedEditCategories[category] {
		return c.JSON(400, "invalid category")
	}
	cleanName := sql.NullString{}
	if trimmed := strings.TrimSpace(req.CleanName); trimmed != "" {
		cleanName = sql.NullString{String: trimmed, Valid: true}
	}

	tx, err := a.DB.Begin()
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
