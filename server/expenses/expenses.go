// Package expenses is the transaction-editing and summary/dashboard API,
// plus RecategorizeAll - the bulk "re-run categorization + series
// reattachment" operation triggered by its own HTTP route. RecategorizeAll
// depends on merchants+fsq+payments, so it lives here rather than inside
// any of those three (which would create an import cycle back through
// this package's own merchants/payments dependencies for
// AllowedEditCategories/Uncategorized).
package expenses

import (
	"database/sql"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"log"
	"strings"
	"time"

	"github.com/devnyxie/jinsei-loop/auth"
	"github.com/devnyxie/jinsei-loop/fsq"
	"github.com/devnyxie/jinsei-loop/merchants"
	"github.com/devnyxie/jinsei-loop/moneyfmt"
	"github.com/devnyxie/jinsei-loop/payments"
	"github.com/devnyxie/jinsei-loop/savings"
	"github.com/google/uuid"
	"github.com/labstack/echo/v5"
)

type Service struct {
	DB       *sql.DB
	Savings  *savings.Service
	FSQ      *fsq.Service
	Payments *payments.Service
}

func NewService(db *sql.DB, savingsSvc *savings.Service, fsqSvc *fsq.Service, paymentsSvc *payments.Service) *Service {
	return &Service{DB: db, Savings: savingsSvc, FSQ: fsqSvc, Payments: paymentsSvc}
}

const expensesPageSize = 50

// RecategorizeHandler - POST /bank/expenses/recategorize - wrapped in
// requireAuth (see main.go)
func (s *Service) RecategorizeHandler(c *echo.Context) error {
	userID := auth.UserIDFromContext(c)
	count, err := s.RecategorizeAll(userID)
	if err != nil {
		log.Println("Error recategorizing transactions:", err)
		return c.JSON(500, "internal server error")
	}
	return c.JSON(200, map[string]int{"recategorized": count})
}

const maxTransactionTitleLength = 120

type updateTransactionRequest struct {
	Category *string `json:"category"`
	Title    *string `json:"title"`
}

// UpdateTransaction - PATCH /bank/transactions/:id - wrapped in
// requireAuth (see main.go). Sets a transaction's category and/or display
// title manually - each gets its own *_manual flag (category_manual,
// clean_merchant_name_manual) so future syncs/recategorize runs (see
// server/bank, this package's RecategorizeAll) don't silently overwrite
// either correction independently of the other. If the user has opted in
// (users.share_categorization_corrections, default true), a category
// correction is also recorded in category_corrections for future review -
// it is NOT auto-promoted into the shared merchant patterns list. A title
// edit is never shared anywhere - it's a personal label (e.g. renaming an
// opaque BLIK payment), not reusable merchant data.
func (s *Service) UpdateTransaction(c *echo.Context) error {
	userID := auth.UserIDFromContext(c)
	txID := c.Param("id")

	var req updateTransactionRequest
	if err := c.Bind(&req); err != nil {
		return c.JSON(400, "invalid request body")
	}
	if req.Category == nil && req.Title == nil {
		return c.JSON(400, "category or title is required")
	}
	if req.Category != nil && !merchants.AllowedEditCategories[*req.Category] {
		return c.JSON(400, "unsupported category")
	}
	if req.Title != nil {
		trimmed := strings.TrimSpace(*req.Title)
		if trimmed == "" {
			return c.JSON(400, "title cannot be empty")
		}
		if len(trimmed) > maxTransactionTitleLength {
			return c.JSON(400, "title is too long")
		}
		req.Title = &trimmed
	}

	var counterparty, description sql.NullString
	err := s.DB.QueryRow(
		`UPDATE bank_transactions t SET
		   category = COALESCE($1, t.category),
		   category_manual = CASE WHEN $1::text IS NOT NULL THEN true ELSE t.category_manual END,
		   clean_merchant_name = COALESCE($2, t.clean_merchant_name),
		   clean_merchant_name_manual = CASE WHEN $2::text IS NOT NULL THEN true ELSE t.clean_merchant_name_manual END
		 WHERE t.id=$3 AND t.account_id IN (
		   SELECT ba.id FROM bank_accounts ba
		   JOIN bank_connections bc ON bc.id = ba.connection_id
		   WHERE bc.user_id = $4
		 )
		 RETURNING t.counterparty_name, t.description`,
		req.Category, req.Title, txID, userID,
	).Scan(&counterparty, &description)
	if err == sql.ErrNoRows {
		return c.JSON(404, "transaction not found")
	}
	if err != nil {
		log.Println("Error updating transaction:", err)
		return c.JSON(500, "internal server error")
	}

	if req.Category != nil {
		var shareCorrections bool
		if err := s.DB.QueryRow("SELECT share_categorization_corrections FROM users WHERE id=$1", userID).Scan(&shareCorrections); err != nil {
			log.Println("Error checking categorization opt-in:", err)
		} else if shareCorrections {
			if _, err := s.DB.Exec(
				"INSERT INTO category_corrections (user_id, counterparty_name, description, category) VALUES ($1, $2, $3, $4)",
				userID, counterparty.String, description, *req.Category,
			); err != nil {
				log.Println("Error recording category correction:", err)
			}
		}
	}

	resp := map[string]any{}
	if req.Category != nil {
		resp["category"] = *req.Category
		resp["category_manual"] = true
	}
	if req.Title != nil {
		resp["clean_merchant_name"] = *req.Title
		resp["clean_merchant_name_manual"] = true
	}
	return c.JSON(200, resp)
}

// ReportTransaction - POST /bank/transactions/:id/report - wrapped in
// requireAuth. One-click flag, no reason field (product decision) -
// snapshots the transaction's current fields into transaction_reports for
// later manual review; this is a dev aid like category_corrections/
// bank_debug_responses, not a support ticket flow (no notification, no
// in-app resolution UI). Idempotent via the transaction_id UNIQUE
// constraint - reporting twice is a no-op.
func (s *Service) ReportTransaction(c *echo.Context) error {
	userID := auth.UserIDFromContext(c)
	txID := c.Param("id")
	_, err := s.DB.Exec(
		`INSERT INTO transaction_reports (user_id, transaction_id, counterparty_name, description, category, amount, currency)
		 SELECT $1, t.id, t.counterparty_name, t.description, t.category, t.amount, t.currency
		 FROM bank_transactions t
		 JOIN bank_accounts ba ON ba.id = t.account_id
		 JOIN bank_connections bc ON bc.id = ba.connection_id
		 WHERE t.id = $2 AND bc.user_id = $1
		 ON CONFLICT (transaction_id) DO NOTHING`,
		userID, txID,
	)
	if err != nil {
		log.Println("Error reporting transaction:", err)
		return c.JSON(500, "internal server error")
	}
	return c.JSON(200, map[string]bool{"reported": true})
}

type expenseTransaction struct {
	ID                      uuid.UUID `json:"id"`
	AccountName             string    `json:"account_name"`
	BookingDate             *string   `json:"booking_date"`
	Amount                  string    `json:"amount"`
	Currency                string    `json:"currency"`
	CreditDebit             string    `json:"credit_debit"`
	Counterparty            string    `json:"counterparty_name"`
	Description             string    `json:"description"`
	Status                  *string   `json:"status"`
	TransactionID           *string   `json:"transaction_id"`
	BalanceAfterAmount      *string   `json:"balance_after_amount"`
	BalanceAfterCurrency    *string   `json:"balance_after_currency"`
	DebtorIBAN              *string   `json:"debtor_iban"`
	CreditorIBAN            *string   `json:"creditor_iban"`
	Category                *string   `json:"category"`
	CleanMerchantName       *string   `json:"clean_merchant_name"`
	CategoryManual          bool      `json:"category_manual"`
	CleanMerchantNameManual bool      `json:"clean_merchant_name_manual"`
	Reported                bool      `json:"reported"`
}

type expensesCursor struct {
	HasDate   bool      `json:"has_date"`
	Date      string    `json:"date,omitempty"`
	CreatedAt time.Time `json:"created_at"`
	ID        uuid.UUID `json:"id"`
}

func encodeCursor(cur expensesCursor) string {
	b, _ := json.Marshal(cur)
	return base64.RawURLEncoding.EncodeToString(b)
}

func decodeCursor(s string) (*expensesCursor, error) {
	b, err := base64.RawURLEncoding.DecodeString(s)
	if err != nil {
		return nil, err
	}
	var cur expensesCursor
	if err := json.Unmarshal(b, &cur); err != nil {
		return nil, err
	}
	return &cur, nil
}

type expensesPageResponse struct {
	Transactions []expenseTransaction `json:"transactions"`
	NextCursor   *string              `json:"next_cursor"`
}

// GetExpensesPage - GET /bank/expenses?cursor= - wrapped in requireAuth
// (see main.go). Cursor-paginated full list, separate from the
// unpaginated GET /bank/transactions used by the small Settings preview
// table (which is untouched by this).
func (s *Service) GetExpensesPage(c *echo.Context) error {
	userID := auth.UserIDFromContext(c)

	var cursor *expensesCursor
	if raw := c.QueryParam("cursor"); raw != "" {
		decoded, err := decodeCursor(raw)
		if err != nil {
			return c.JSON(400, "invalid cursor")
		}
		cursor = decoded
	}

	args := []any{userID}
	where := "bc.user_id = $1"

	if cursor != nil {
		if cursor.HasDate {
			where += fmt.Sprintf(` AND (
				(t.booking_date IS NOT NULL AND (
					t.booking_date < $%d
					OR (t.booking_date = $%d AND t.created_at < $%d)
					OR (t.booking_date = $%d AND t.created_at = $%d AND t.id < $%d)
				))
				OR t.booking_date IS NULL
			)`, len(args)+1, len(args)+1, len(args)+2, len(args)+1, len(args)+2, len(args)+3)
			args = append(args, cursor.Date, cursor.CreatedAt, cursor.ID)
		} else {
			where += fmt.Sprintf(` AND t.booking_date IS NULL AND (
				t.created_at < $%d OR (t.created_at = $%d AND t.id < $%d)
			)`, len(args)+1, len(args)+1, len(args)+2)
			args = append(args, cursor.CreatedAt, cursor.ID)
		}
	}

	args = append(args, expensesPageSize+1)
	query := fmt.Sprintf(`
		SELECT t.id, COALESCE(ba.name, ''), t.booking_date, t.amount, t.currency,
		       t.credit_debit, COALESCE(t.counterparty_name, ''), COALESCE(t.description, ''),
		       t.status, t.transaction_id, t.balance_after_amount, t.balance_after_currency,
		       t.debtor_iban, t.creditor_iban, t.category, t.clean_merchant_name, t.created_at,
		       t.category_manual, t.clean_merchant_name_manual,
		       EXISTS(SELECT 1 FROM transaction_reports r WHERE r.transaction_id = t.id)
		FROM bank_transactions t
		JOIN bank_accounts ba ON ba.id = t.account_id
		JOIN bank_connections bc ON bc.id = ba.connection_id
		WHERE %s
		ORDER BY t.booking_date DESC NULLS LAST, t.created_at DESC, t.id DESC
		LIMIT $%d`, where, len(args))

	rows, err := s.DB.Query(query, args...)
	if err != nil {
		log.Println("Error querying expenses page:", err)
		return c.JSON(500, "internal server error")
	}
	defer rows.Close()

	type scannedRow struct {
		tx          expenseTransaction
		bookingDate sql.NullTime
		createdAt   time.Time
	}
	var scanned []scannedRow
	for rows.Next() {
		var r scannedRow
		var status, transactionID, balanceAmount, balanceCurrency, debtorIBAN, creditorIBAN, category, cleanName sql.NullString
		if err := rows.Scan(
			&r.tx.ID, &r.tx.AccountName, &r.bookingDate, &r.tx.Amount, &r.tx.Currency,
			&r.tx.CreditDebit, &r.tx.Counterparty, &r.tx.Description,
			&status, &transactionID, &balanceAmount, &balanceCurrency, &debtorIBAN, &creditorIBAN,
			&category, &cleanName, &r.createdAt, &r.tx.CategoryManual, &r.tx.CleanMerchantNameManual,
			&r.tx.Reported,
		); err != nil {
			log.Println("Error scanning expense row:", err)
			continue
		}
		if r.bookingDate.Valid {
			s := r.bookingDate.Time.Format("2006-01-02")
			r.tx.BookingDate = &s
		}
		if status.Valid {
			r.tx.Status = &status.String
		}
		if transactionID.Valid {
			r.tx.TransactionID = &transactionID.String
		}
		if balanceAmount.Valid {
			r.tx.BalanceAfterAmount = &balanceAmount.String
		}
		if balanceCurrency.Valid {
			r.tx.BalanceAfterCurrency = &balanceCurrency.String
		}
		if debtorIBAN.Valid {
			r.tx.DebtorIBAN = &debtorIBAN.String
		}
		if creditorIBAN.Valid {
			r.tx.CreditorIBAN = &creditorIBAN.String
		}
		if category.Valid {
			r.tx.Category = &category.String
		}
		if cleanName.Valid {
			r.tx.CleanMerchantName = &cleanName.String
		}
		scanned = append(scanned, r)
	}

	resp := expensesPageResponse{Transactions: []expenseTransaction{}}
	hasMore := len(scanned) > expensesPageSize
	if hasMore {
		scanned = scanned[:expensesPageSize]
	}
	for _, r := range scanned {
		resp.Transactions = append(resp.Transactions, r.tx)
	}
	if hasMore && len(scanned) > 0 {
		last := scanned[len(scanned)-1]
		next := encodeCursor(expensesCursor{
			HasDate:   last.bookingDate.Valid,
			Date:      *last.tx.BookingDate,
			CreatedAt: last.createdAt,
			ID:        last.tx.ID,
		})
		if !last.bookingDate.Valid {
			next = encodeCursor(expensesCursor{HasDate: false, CreatedAt: last.createdAt, ID: last.tx.ID})
		}
		resp.NextCursor = &next
	}

	return c.JSON(200, resp)
}

type categoryAmount struct {
	Category string `json:"category"`
	Amount   string `json:"amount"`
}

type monthlyTrendPoint struct {
	Month      string           `json:"month"`
	ByCategory []categoryAmount `json:"by_category"`
}

type balancePoint struct {
	Date    string `json:"date"`
	Balance string `json:"balance"`
}

type expensesSummaryResponse struct {
	ThisMonthSpend         string   `json:"this_month_spend"`
	SpendChangePct         *float64 `json:"spend_change_percent"`
	SafeToSpend            string   `json:"safe_to_spend"`
	CurrentBalance         string   `json:"current_balance"`
	BalanceChangeThisMonth string   `json:"balance_change_this_month"`
	AvgMonthlySpend        string   `json:"avg_monthly_spend"`
	AvgWindowMonths        int      `json:"avg_window_months"`
	// SavingsReserve is the total across every savings goal (see
	// server/savings) - per-goal detail lives in GET /users/me/savings-goals,
	// not here.
	SavingsReserve   string              `json:"savings_reserve"`
	Currency         string              `json:"currency"`
	TransactionCount int                 `json:"transaction_count"`
	ByCategory       []categoryAmount    `json:"by_category"`
	MonthlyTrend     []monthlyTrendPoint `json:"monthly_trend"`
	BalanceHistory   []balancePoint      `json:"balance_history"`
}

// currentBalance approximates a user's current balance from each account's
// most recent synced transaction's balance_after_amount (no live-balance
// API call - see CLAUDE.md, only transactions are pulled), summed across
// accounts in case of more than one.
func (s *Service) currentBalance(userID uuid.UUID) (float64, error) {
	var balance sql.NullFloat64
	err := s.DB.QueryRow(
		`SELECT SUM(latest.balance_after_amount)
		 FROM (
		   SELECT DISTINCT ON (t.account_id) t.balance_after_amount
		   FROM bank_transactions t
		   JOIN bank_accounts ba ON ba.id = t.account_id
		   JOIN bank_connections bc ON bc.id = ba.connection_id
		   WHERE bc.user_id = $1 AND t.balance_after_amount IS NOT NULL
		   ORDER BY t.account_id, t.booking_date DESC NULLS LAST, t.created_at DESC
		 ) latest`,
		userID,
	).Scan(&balance)
	return balance.Float64, err
}

// balanceAtMonthStart approximates the summed balance across all of a
// user's accounts as of the start of the current month, so
// GetExpensesSummary can report a "change this month" delta next to
// currentBalance. Per account: the latest balance_after_amount strictly
// before the cutoff, or - if the account has no snapshot that old (e.g.
// connected mid-month) - its own earliest known balance, so a freshly
// connected account contributes 0 to the delta instead of registering as
// a fake swing equal to its whole balance.
func (s *Service) balanceAtMonthStart(userID uuid.UUID, monthStart time.Time) (float64, error) {
	rows, err := s.DB.Query(
		`SELECT
		   (SELECT t.balance_after_amount FROM bank_transactions t
		    WHERE t.account_id = ba.id AND t.balance_after_amount IS NOT NULL
		      AND t.booking_date < $2::date
		    ORDER BY t.booking_date DESC, t.created_at DESC LIMIT 1) AS before_month,
		   (SELECT t.balance_after_amount FROM bank_transactions t
		    WHERE t.account_id = ba.id AND t.balance_after_amount IS NOT NULL
		    ORDER BY t.booking_date ASC NULLS LAST, t.created_at ASC LIMIT 1) AS earliest
		 FROM bank_accounts ba
		 JOIN bank_connections bc ON bc.id = ba.connection_id
		 WHERE bc.user_id = $1`,
		userID, monthStart.Format("2006-01-02"),
	)
	if err != nil {
		return 0, err
	}
	defer rows.Close()
	var total float64
	for rows.Next() {
		var beforeMonth, earliest sql.NullFloat64
		if err := rows.Scan(&beforeMonth, &earliest); err != nil {
			return 0, err
		}
		switch {
		case beforeMonth.Valid:
			total += beforeMonth.Float64
		case earliest.Valid:
			total += earliest.Float64
		}
	}
	return total, rows.Err()
}

// GetExpensesSummary - GET /bank/expenses/summary - wrapped in requireAuth
// (see main.go)
func (s *Service) GetExpensesSummary(c *echo.Context) error {
	userID := auth.UserIDFromContext(c)

	now := time.Now().In(moneyfmt.WarsawLocation)
	monthStart := time.Date(now.Year(), now.Month(), 1, 0, 0, 0, 0, moneyfmt.WarsawLocation)
	monthEnd := monthStart.AddDate(0, 1, 0)
	trendStart := monthStart.AddDate(0, -5, 0)
	avgWindowStart := monthStart.AddDate(0, -6, 0)
	daysElapsed := now.Day()
	prevMonthStart := monthStart.AddDate(0, -1, 0)
	prevWindowEnd := prevMonthStart.AddDate(0, 0, daysElapsed)
	if prevWindowEnd.After(monthStart) {
		prevWindowEnd = monthStart
	}

	var monthSpend float64
	var currency string
	var transactionCount int
	err := s.DB.QueryRow(
		`SELECT COALESCE(SUM(CASE WHEN t.credit_debit='DBIT' AND COALESCE(t.category,'Uncategorized')<>'Transfer' THEN t.amount ELSE 0 END), 0),
		        COALESCE(MAX(t.currency), ''),
		        COUNT(*)
		 FROM bank_transactions t
		 JOIN bank_accounts ba ON ba.id = t.account_id
		 JOIN bank_connections bc ON bc.id = ba.connection_id
		 WHERE bc.user_id = $1 AND t.booking_date >= $2::date AND t.booking_date < $3::date`,
		userID, monthStart.Format("2006-01-02"), monthEnd.Format("2006-01-02"),
	).Scan(&monthSpend, &currency, &transactionCount)
	if err != nil {
		log.Println("Error querying expenses summary totals:", err)
		return c.JSON(500, "internal server error")
	}

	// Same-number-of-days-into-last-month spend, for an apples-to-apples
	// "vs last month" comparison rather than comparing a partial month
	// against a full one (which would look artificially green all month).
	var prevPartialSpend sql.NullFloat64
	err = s.DB.QueryRow(
		`SELECT SUM(t.amount)
		 FROM bank_transactions t
		 JOIN bank_accounts ba ON ba.id = t.account_id
		 JOIN bank_connections bc ON bc.id = ba.connection_id
		 WHERE bc.user_id = $1 AND t.credit_debit = 'DBIT'
		   AND COALESCE(t.category, 'Uncategorized') <> 'Transfer'
		   AND t.booking_date >= $2::date AND t.booking_date < $3::date`,
		userID, prevMonthStart.Format("2006-01-02"), prevWindowEnd.Format("2006-01-02"),
	).Scan(&prevPartialSpend)
	if err != nil {
		log.Println("Error querying previous month partial spend:", err)
		return c.JSON(500, "internal server error")
	}
	var spendChangePct *float64
	if transactionCount > 0 && prevPartialSpend.Valid && prevPartialSpend.Float64 > 0 {
		pct := (monthSpend - prevPartialSpend.Float64) / prevPartialSpend.Float64 * 100
		spendChangePct = &pct
	}

	currentBalance, err := s.currentBalance(userID)
	if err != nil {
		log.Println("Error querying current balance:", err)
		return c.JSON(500, "internal server error")
	}

	balanceStart, err := s.balanceAtMonthStart(userID, monthStart)
	if err != nil {
		log.Println("Error querying balance at start of month:", err)
		return c.JSON(500, "internal server error")
	}
	balanceChangeThisMonth := fmt.Sprintf("%+.2f", currentBalance-balanceStart)

	// Average of the last up to 6 complete months' spend (current month
	// excluded - it's still in progress) so "safe to spend" reflects a
	// typical month, not a partial one. avgWindowMonths is however many of
	// those months actually have data (e.g. 2 right now, bounded by the
	// 90-day sync window) - surfaced to the frontend so the tooltip can be
	// honest about the sample size instead of implying a full 6 months.
	var avgMonthlySpend sql.NullFloat64
	var avgWindowMonths int
	err = s.DB.QueryRow(
		`SELECT AVG(month_total), COUNT(*) FROM (
		   SELECT SUM(t.amount) AS month_total
		   FROM bank_transactions t
		   JOIN bank_accounts ba ON ba.id = t.account_id
		   JOIN bank_connections bc ON bc.id = ba.connection_id
		   WHERE bc.user_id = $1 AND t.credit_debit = 'DBIT'
		     AND COALESCE(t.category, 'Uncategorized') <> 'Transfer'
		     AND t.booking_date >= $2::date AND t.booking_date < $3::date
		   GROUP BY date_trunc('month', t.booking_date)
		 ) monthly`,
		userID, avgWindowStart.Format("2006-01-02"), monthStart.Format("2006-01-02"),
	).Scan(&avgMonthlySpend, &avgWindowMonths)
	if err != nil {
		log.Println("Error querying average monthly spend:", err)
		return c.JSON(500, "internal server error")
	}

	// Sum of every savings goal's reserve (see server/savings) - per-goal
	// detail lives in GET /users/me/savings-goals, this endpoint only
	// needs the total to compute "safe to spend".
	savingsReserve, err := s.Savings.TotalSavingsReserve(userID)
	if err != nil {
		log.Println("Error querying savings goals total:", err)
		return c.JSON(500, "internal server error")
	}

	safeToSpend := currentBalance - avgMonthlySpend.Float64 - savingsReserve

	byCategory := []categoryAmount{}
	catRows, err := s.DB.Query(
		`SELECT COALESCE(t.category, 'Uncategorized'), SUM(t.amount)
		 FROM bank_transactions t
		 JOIN bank_accounts ba ON ba.id = t.account_id
		 JOIN bank_connections bc ON bc.id = ba.connection_id
		 WHERE bc.user_id = $1 AND t.credit_debit = 'DBIT'
		   AND COALESCE(t.category, 'Uncategorized') <> 'Transfer'
		   AND t.booking_date >= $2::date AND t.booking_date < $3::date
		 GROUP BY 1 ORDER BY 2 DESC`,
		userID, monthStart.Format("2006-01-02"), monthEnd.Format("2006-01-02"),
	)
	if err != nil {
		log.Println("Error querying expenses by category:", err)
		return c.JSON(500, "internal server error")
	}
	for catRows.Next() {
		var cat string
		var amt float64
		if err := catRows.Scan(&cat, &amt); err != nil {
			continue
		}
		byCategory = append(byCategory, categoryAmount{Category: cat, Amount: moneyfmt.FormatAmount(amt)})
	}
	catRows.Close()

	trendRows, err := s.DB.Query(
		`SELECT date_trunc('month', t.booking_date)::date, COALESCE(t.category, 'Uncategorized'), SUM(t.amount)
		 FROM bank_transactions t
		 JOIN bank_accounts ba ON ba.id = t.account_id
		 JOIN bank_connections bc ON bc.id = ba.connection_id
		 WHERE bc.user_id = $1 AND t.credit_debit = 'DBIT'
		   AND COALESCE(t.category, 'Uncategorized') <> 'Transfer'
		   AND t.booking_date >= $2::date
		 GROUP BY 1, 2 ORDER BY 1, 2`,
		userID, trendStart.Format("2006-01-02"),
	)
	if err != nil {
		log.Println("Error querying expenses trend:", err)
		return c.JSON(500, "internal server error")
	}
	defer trendRows.Close()

	trendByMonth := map[string]*monthlyTrendPoint{}
	var trendOrder []string
	for trendRows.Next() {
		var month time.Time
		var cat string
		var amt float64
		if err := trendRows.Scan(&month, &cat, &amt); err != nil {
			continue
		}
		key := month.Format("2006-01")
		point, ok := trendByMonth[key]
		if !ok {
			point = &monthlyTrendPoint{Month: key}
			trendByMonth[key] = point
			trendOrder = append(trendOrder, key)
		}
		point.ByCategory = append(point.ByCategory, categoryAmount{Category: cat, Amount: moneyfmt.FormatAmount(amt)})
	}
	monthlyTrend := make([]monthlyTrendPoint, 0, len(trendOrder))
	for _, key := range trendOrder {
		monthlyTrend = append(monthlyTrend, *trendByMonth[key])
	}

	// Full available balance history (not windowed like the spend trend -
	// it's cheap and more informative to show everything that's synced),
	// one point per transaction that actually carries a balance snapshot.
	balanceHistory := []balancePoint{}
	balRows, err := s.DB.Query(
		`SELECT t.booking_date, t.balance_after_amount
		 FROM bank_transactions t
		 JOIN bank_accounts ba ON ba.id = t.account_id
		 JOIN bank_connections bc ON bc.id = ba.connection_id
		 WHERE bc.user_id = $1 AND t.balance_after_amount IS NOT NULL AND t.booking_date IS NOT NULL
		 ORDER BY t.booking_date, t.created_at`,
		userID,
	)
	if err != nil {
		log.Println("Error querying balance history:", err)
		return c.JSON(500, "internal server error")
	}
	defer balRows.Close()
	for balRows.Next() {
		var date time.Time
		var balance float64
		if err := balRows.Scan(&date, &balance); err != nil {
			continue
		}
		balanceHistory = append(balanceHistory, balancePoint{
			Date:    date.Format("2006-01-02"),
			Balance: moneyfmt.FormatAmount(balance),
		})
	}

	return c.JSON(200, expensesSummaryResponse{
		ThisMonthSpend:         moneyfmt.FormatAmount(monthSpend),
		SpendChangePct:         spendChangePct,
		SafeToSpend:            moneyfmt.FormatAmount(safeToSpend),
		CurrentBalance:         moneyfmt.FormatAmount(currentBalance),
		BalanceChangeThisMonth: balanceChangeThisMonth,
		AvgMonthlySpend:        moneyfmt.FormatAmount(avgMonthlySpend.Float64),
		AvgWindowMonths:        avgWindowMonths,
		SavingsReserve:         moneyfmt.FormatAmount(savingsReserve),
		Currency:               currency,
		TransactionCount:       transactionCount,
		ByCategory:             byCategory,
		MonthlyTrend:           monthlyTrend,
		BalanceHistory:         balanceHistory,
	})
}
