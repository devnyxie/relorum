package main

import (
	"database/sql"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"log"
	"strconv"
	"time"

	"github.com/google/uuid"
	"github.com/labstack/echo/v5"
)

const expensesPageSize = 50

// warsawLocation anchors month-boundary math to the bank's local calendar
// (Erste Bank Polska) rather than the server's own timezone (likely UTC) -
// otherwise a transaction near midnight could land in the wrong month.
// Hardcoded for now (single bank, single country); revisit if a second
// ASPSP in another timezone is ever connected.
var warsawLocation = func() *time.Location {
	loc, err := time.LoadLocation("Europe/Warsaw")
	if err != nil {
		return time.UTC
	}
	return loc
}()

func formatAmount(f float64) string {
	return strconv.FormatFloat(f, 'f', 2, 64)
}

// POST /bank/expenses/recategorize - wrapped in requireAuth (see main.go)
func (a *App) recategorizeHandler(c *echo.Context) error {
	userID := userIDFromContext(c)
	count, err := a.recategorizeAll(userID)
	if err != nil {
		log.Println("Error recategorizing transactions:", err)
		return c.JSON(500, "internal server error")
	}
	return c.JSON(200, map[string]int{"recategorized": count})
}

type expenseTransaction struct {
	ID                   uuid.UUID `json:"id"`
	AccountName          string    `json:"account_name"`
	BookingDate          *string   `json:"booking_date"`
	Amount               string    `json:"amount"`
	Currency             string    `json:"currency"`
	CreditDebit          string    `json:"credit_debit"`
	Counterparty         string    `json:"counterparty_name"`
	Description          string    `json:"description"`
	Status               *string   `json:"status"`
	TransactionID        *string   `json:"transaction_id"`
	BalanceAfterAmount   *string   `json:"balance_after_amount"`
	BalanceAfterCurrency *string   `json:"balance_after_currency"`
	DebtorIBAN           *string   `json:"debtor_iban"`
	CreditorIBAN         *string   `json:"creditor_iban"`
	Category             *string   `json:"category"`
	CleanMerchantName    *string   `json:"clean_merchant_name"`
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

// GET /bank/expenses?cursor= - wrapped in requireAuth (see main.go)
// Cursor-paginated full list, separate from the unpaginated
// GET /bank/transactions used by the small Settings preview table (which
// is untouched by this).
func (a *App) getExpensesPage(c *echo.Context) error {
	userID := userIDFromContext(c)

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
		       t.debtor_iban, t.creditor_iban, t.category, t.clean_merchant_name, t.created_at
		FROM bank_transactions t
		JOIN bank_accounts ba ON ba.id = t.account_id
		JOIN bank_connections bc ON bc.id = ba.connection_id
		WHERE %s
		ORDER BY t.booking_date DESC NULLS LAST, t.created_at DESC, t.id DESC
		LIMIT $%d`, where, len(args))

	rows, err := a.DB.Query(query, args...)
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
			&category, &cleanName, &r.createdAt,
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

type expensesSummaryResponse struct {
	ThisMonthSpend   string              `json:"this_month_spend"`
	FreeMoneyApprox  string              `json:"free_money_approx"`
	Currency         string              `json:"currency"`
	TransactionCount int                 `json:"transaction_count"`
	ByCategory       []categoryAmount    `json:"by_category"`
	MonthlyTrend     []monthlyTrendPoint `json:"monthly_trend"`
}

// GET /bank/expenses/summary - wrapped in requireAuth (see main.go)
func (a *App) getExpensesSummary(c *echo.Context) error {
	userID := userIDFromContext(c)

	now := time.Now().In(warsawLocation)
	monthStart := time.Date(now.Year(), now.Month(), 1, 0, 0, 0, 0, warsawLocation)
	monthEnd := monthStart.AddDate(0, 1, 0)
	trendStart := monthStart.AddDate(0, -5, 0)

	var monthSpend, monthIncome float64
	var currency string
	var transactionCount int
	err := a.DB.QueryRow(
		`SELECT COALESCE(SUM(CASE WHEN t.credit_debit='DBIT' AND COALESCE(t.category,'Uncategorized')<>'Transfer' THEN t.amount ELSE 0 END), 0),
		        COALESCE(SUM(CASE WHEN t.credit_debit='CRDT' AND COALESCE(t.category,'Uncategorized')<>'Transfer' THEN t.amount ELSE 0 END), 0),
		        COALESCE(MAX(t.currency), ''),
		        COUNT(*)
		 FROM bank_transactions t
		 JOIN bank_accounts ba ON ba.id = t.account_id
		 JOIN bank_connections bc ON bc.id = ba.connection_id
		 WHERE bc.user_id = $1 AND t.booking_date >= $2::date AND t.booking_date < $3::date`,
		userID, monthStart.Format("2006-01-02"), monthEnd.Format("2006-01-02"),
	).Scan(&monthSpend, &monthIncome, &currency, &transactionCount)
	if err != nil {
		log.Println("Error querying expenses summary totals:", err)
		return c.JSON(500, "internal server error")
	}

	byCategory := []categoryAmount{}
	catRows, err := a.DB.Query(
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
		byCategory = append(byCategory, categoryAmount{Category: cat, Amount: formatAmount(amt)})
	}
	catRows.Close()

	trendRows, err := a.DB.Query(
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
		point.ByCategory = append(point.ByCategory, categoryAmount{Category: cat, Amount: formatAmount(amt)})
	}
	monthlyTrend := make([]monthlyTrendPoint, 0, len(trendOrder))
	for _, key := range trendOrder {
		monthlyTrend = append(monthlyTrend, *trendByMonth[key])
	}

	return c.JSON(200, expensesSummaryResponse{
		ThisMonthSpend:   formatAmount(monthSpend),
		FreeMoneyApprox:  formatAmount(monthIncome - monthSpend),
		Currency:         currency,
		TransactionCount: transactionCount,
		ByCategory:       byCategory,
		MonthlyTrend:     monthlyTrend,
	})
}
