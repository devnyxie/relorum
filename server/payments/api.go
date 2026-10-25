package payments

import (
	"database/sql"
	"encoding/json"
	"log"
	"strings"

	"github.com/devnyxie/relorum/auth"
	"github.com/devnyxie/relorum/merchants"
	"github.com/google/uuid"
	"github.com/labstack/echo/v5"
)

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

type Charge struct {
	Date   string  `json:"date"`
	Amount float64 `json:"amount"`
}

// Enough charges to chart a year or two without sending a payee's whole
// history.
const chargesPerSeries = 24

// AmountVariesThreshold: a series' amount shows as "~varies" once its
// coefficient of variation (stddev/mean) crosses this - below it, float
// noise from Welford's incremental update shouldn't read as a real
// signal. Also used by items.go, see PaymentSeriesSuggestion.
const AmountVariesThreshold = 0.01

// GetPaymentSeries - GET /payment-series?status=suggested|dismissed|
// categorized|tracked - wrapped in requireAuth. 'suggested' is derived live
// (Suggestions); the rest are the user's stored decisions.
// displayName/category fall back to the most recent member transaction's
// own fields whenever the series has no override yet, so a suggestion
// shows exactly what the transaction list already shows.
func (s *Service) GetPaymentSeries(c *echo.Context) error {
	userID := auth.UserIDFromContext(c)
	status := c.QueryParam("status")
	if status == "" {
		status = "suggested"
	}

	const columns = `SELECT ps.id, ps.currency, ps.amount_mean, ps.amount_stddev, ps.occurrence_count,
	        ps.first_seen, ps.last_seen, ps.avg_interval_days, ps.confidence, ps.status,
	        ps.resolved_name, ps.resolved_category
	 FROM payment_series_resolved ps`
	var rows *sql.Rows
	var err error
	switch status {
	case "suggested":
		var ids []uuid.UUID
		if ids, err = Suggestions(s.DB, userID); err == nil {
			rows, err = s.DB.Query(columns+` WHERE ps.user_id = $1 AND ps.id = ANY($2::uuid[]) ORDER BY ps.confidence DESC`, userID, uuidStrings(ids))
		}
	case "dismissed", "categorized", "tracked":
		rows, err = s.DB.Query(columns+` WHERE ps.user_id = $1 AND ps.status = $2 ORDER BY ps.confidence DESC`, userID, status)
	default:
		return c.JSON(400, "invalid status")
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
		if sug.Status == "open" {
			sug.Status = "suggested"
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
// requireAuth. Sticky: Suggestions only offers open series, so a dismissed
// one never comes back as more occurrences land.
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

type dismissPaymentSeriesRequest struct {
	IDs []uuid.UUID `json:"ids"`
}

// DismissPaymentSeriesBatch - POST /payment-series/dismiss - "Dismiss all".
// Takes the ids the user saw rather than "every suggestion", so one a sync
// promoted after the page loaded isn't dismissed unseen. Only the caller's
// still-open series change.
func (s *Service) DismissPaymentSeriesBatch(c *echo.Context) error {
	userID := auth.UserIDFromContext(c)
	var req dismissPaymentSeriesRequest
	if err := json.NewDecoder(c.Request().Body).Decode(&req); err != nil || len(req.IDs) == 0 {
		return c.JSON(400, "ids required")
	}
	res, err := s.DB.Exec(
		`UPDATE payment_series SET status='dismissed', updated_at=now()
		 WHERE user_id=$1 AND id = ANY($2::uuid[]) AND status='open'`,
		userID, uuidStrings(req.IDs),
	)
	if err != nil {
		log.Println("Error dismissing payment series:", err)
		return c.JSON(500, "internal server error")
	}
	n, _ := res.RowsAffected()
	return c.JSON(200, map[string]int64{"dismissed": n})
}

// RestorePaymentSeries - POST /payment-series/:id/restore - puts a dismissed
// suggestion back in the feed.
func (s *Service) RestorePaymentSeries(c *echo.Context) error {
	userID := auth.UserIDFromContext(c)
	id, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(400, "invalid payment series id")
	}
	res, err := s.DB.Exec(
		`UPDATE payment_series SET status='open', updated_at=now()
		 WHERE id=$1 AND user_id=$2 AND status='dismissed'`,
		id, userID,
	)
	if err != nil {
		log.Println("Error restoring payment series:", err)
		return c.JSON(500, "internal server error")
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return c.JSON(404, "dismissed payment series not found")
	}
	return c.JSON(200, map[string]string{"status": "open"})
}

type categorizePaymentSeriesRequest struct {
	Category  string `json:"category"`
	CleanName string `json:"cleanName"`
}

// CategorizePaymentSeries - POST /payment-series/:id/categorize - wrapped
// in requireAuth. The "just categorize, don't track as an item" action:
// resolves the series and retroactively applies the category/name to
// every already-clustered transaction, with category_manual=true so a
// later resync/recategorize doesn't revert them (see
// AttachTransactionToSeries for how a future transaction gets the same
// treatment).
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
	var cleanName *string
	if trimmed := strings.TrimSpace(req.CleanName); trimmed != "" {
		cleanName = &trimmed
	}

	if err := s.UpdateSeriesFields(id, &category, cleanName); err != nil {
		log.Println("Error categorizing payment series:", err)
		return c.JSON(500, "internal server error")
	}

	return c.JSON(200, map[string]string{"status": "categorized"})
}

func uuidStrings(ids []uuid.UUID) []string {
	out := make([]string, len(ids))
	for i, id := range ids {
		out[i] = id.String()
	}
	return out
}
