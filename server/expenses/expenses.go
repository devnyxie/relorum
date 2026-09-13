// Package expenses is the transaction-editing and summary/dashboard API,
// plus RecategorizeAll (bulk re-categorize + series reattachment).
// RecategorizeAll depends on merchants+fsq+payments, so it lives here
// rather than in any of those three, which would cycle back through this
// package's own dependency on them.
package expenses

import (
	"database/sql"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"log"
	"strconv"
	"strings"
	"time"

	"github.com/devnyxie/relorum/auth"
	"github.com/devnyxie/relorum/fsq"
	"github.com/devnyxie/relorum/merchants"
	"github.com/devnyxie/relorum/moneyfmt"
	"github.com/devnyxie/relorum/payments"
	"github.com/devnyxie/relorum/savings"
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

const defaultExpensesPageSize = 50

// allowedExpensesPageSizes backs the page-size selector in the expenses
// table UI - an allowlist (not an arbitrary client-supplied int) so a
// request can never force an unbounded LIMIT.
var allowedExpensesPageSizes = map[int]bool{25: true, 50: true, 100: true, 200: true}

// exportRowCap is a safety net, not a feature limit - CSV export has no
// pagination, so this bounds worst-case query cost if filters are broad.
const exportRowCap = 20000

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
// requireAuth. Sets category and/or display title manually, each with its
// own *_manual flag so a later sync/recategorize doesn't overwrite it. A
// category correction is recorded in category_corrections for review (if
// opted in) but never auto-promoted into the shared pattern list; a title
// edit is a personal label, never shared.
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
// requireAuth. One-click flag (no reason field): snapshots the
// transaction into transaction_reports for manual review, not a support
// ticket flow. Idempotent via a UNIQUE constraint on transaction_id.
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

// sortField/sortDir/sortSpecs are the allowlist that makes dynamic
// ORDER BY safe: a client's `sort` query param only ever selects a map
// key here, never a SQL identifier directly - the identifier that
// actually reaches the query string is always one of the trusted
// `column` values below.
type sortField string

const (
	sortDate     sortField = "date"
	sortAmount   sortField = "amount"
	sortMerchant sortField = "merchant"
	sortCategory sortField = "category"
)

type sortDir string

const (
	dirAsc  sortDir = "asc"
	dirDesc sortDir = "desc"
)

type sortSpec struct {
	column   string // trusted SQL column/expression, never client-controlled
	cast     string // SQL type the cursor's opaque string value is cast to
	nullable bool
}

// balance-after is deliberately absent - it's a running total whose
// meaning depends entirely on chronological order, not a property of the
// row, so sorting by it would produce a column of numbers with no
// coherent interpretation. The frontend hides that column outside the
// default date sort for the same reason.
var sortSpecs = map[sortField]sortSpec{
	sortDate:     {column: "t.booking_date", cast: "date", nullable: true},
	sortAmount:   {column: "t.amount", cast: "numeric", nullable: false},
	sortMerchant: {column: "COALESCE(t.clean_merchant_name, t.counterparty_name)", cast: "text", nullable: true},
	sortCategory: {column: "t.category", cast: "text", nullable: true},
}

func defaultSortDir(field sortField) sortDir {
	if field == sortMerchant || field == sortCategory {
		return dirAsc
	}
	return dirDesc
}

func parseSort(c *echo.Context) (sortField, sortDir, error) {
	field := sortDate
	if raw := c.QueryParam("sort"); raw != "" {
		field = sortField(raw)
		if _, ok := sortSpecs[field]; !ok {
			return "", "", fmt.Errorf("unsupported sort field")
		}
	}
	dir := defaultSortDir(field)
	if raw := c.QueryParam("dir"); raw != "" {
		switch sortDir(raw) {
		case dirAsc, dirDesc:
			dir = sortDir(raw)
		default:
			return "", "", fmt.Errorf("unsupported sort direction")
		}
	}
	return field, dir, nil
}

func parseLimit(c *echo.Context) (int, error) {
	raw := c.QueryParam("limit")
	if raw == "" {
		return defaultExpensesPageSize, nil
	}
	n, err := strconv.Atoi(raw)
	if err != nil || !allowedExpensesPageSizes[n] {
		return 0, fmt.Errorf("unsupported limit")
	}
	return n, nil
}

// expensesCursor is generalized to whatever sort produced the page it
// was issued from. Field/Dir are echoed back and re-validated against
// the request's current sort/dir (see GetExpensesPage) so a cursor can
// never be replayed against a different sort than the one that minted
// it - that would silently corrupt pagination rather than erroring.
type expensesCursor struct {
	Field    sortField `json:"f"`
	Dir      sortDir   `json:"d"`
	Value    *string   `json:"v,omitempty"` // last row's sort-column value; nil means NULL
	HasValue bool      `json:"hv"`
	ID       uuid.UUID `json:"id"`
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

// buildCursorPredicate generalizes the old fixed 3-column keyset
// predicate to whatever sort field/direction is active, with `t.id`
// always the final tiebreak. NULLs sort last regardless of direction
// (see the explicit NULLS LAST in the ORDER BY this pairs with), so a
// cursor minted from a non-null row must also match the remaining NULL
// rows once it runs out of non-null ones, and a cursor already inside
// the NULL tail only needs the id tiebreak.
func buildCursorPredicate(spec sortSpec, dir sortDir, cur *expensesCursor, argN int) (string, []any) {
	op, idOp := "<", "<"
	if dir == dirAsc {
		op, idOp = ">", ">"
	}
	cast := func(n int) string { return fmt.Sprintf("$%d::%s", n, spec.cast) }

	if !spec.nullable {
		pred := fmt.Sprintf(`(%s %s %s OR (%s = %s AND t.id %s $%d))`,
			spec.column, op, cast(argN), spec.column, cast(argN), idOp, argN+1)
		return pred, []any{*cur.Value, cur.ID}
	}
	if cur.HasValue {
		pred := fmt.Sprintf(`((%s IS NOT NULL AND (%s %s %s OR (%s = %s AND t.id %s $%d))) OR %s IS NULL)`,
			spec.column, spec.column, op, cast(argN), spec.column, cast(argN), idOp, argN+1, spec.column)
		return pred, []any{*cur.Value, cur.ID}
	}
	pred := fmt.Sprintf(`(%s IS NULL AND t.id %s $%d)`, spec.column, idOp, argN)
	return pred, []any{cur.ID}
}

// expensesFilters is the parsed, validated shape of every filter query
// param on GET /bank/expenses and GET /bank/expenses/export - shared so
// the two endpoints can never drift on what a given filter means.
type expensesFilters struct {
	Categories []string
	Query      string
	DateFrom   string // "" = unset, else "YYYY-MM-DD"
	DateTo     string
	AmountMin  string // "" = unset, else a decimal string
	AmountMax  string
	Direction  string // "" = unset, else "CRDT" or "DBIT"
	Reported   *bool
}

const maxExpensesSearchLength = 200

// parseExpensesFilters validates every filter param up front - anything
// malformed is a 400, never a silent fallback that would make a filter
// quietly do nothing.
func parseExpensesFilters(c *echo.Context) (expensesFilters, error) {
	var f expensesFilters

	for _, cat := range c.QueryParams()["category"] {
		if !merchants.AllowedEditCategories[cat] && cat != merchants.Uncategorized {
			return f, fmt.Errorf("unsupported category")
		}
		f.Categories = append(f.Categories, cat)
	}

	if q := strings.TrimSpace(c.QueryParam("q")); q != "" {
		if len(q) > maxExpensesSearchLength {
			return f, fmt.Errorf("search text too long")
		}
		f.Query = q
	}

	if raw := c.QueryParam("date_from"); raw != "" {
		if _, err := time.Parse("2006-01-02", raw); err != nil {
			return f, fmt.Errorf("invalid date_from")
		}
		f.DateFrom = raw
	}
	if raw := c.QueryParam("date_to"); raw != "" {
		if _, err := time.Parse("2006-01-02", raw); err != nil {
			return f, fmt.Errorf("invalid date_to")
		}
		f.DateTo = raw
	}
	if f.DateFrom != "" && f.DateTo != "" && f.DateFrom > f.DateTo {
		return f, fmt.Errorf("date_from must be before date_to")
	}

	parseAmount := func(param string) (string, error) {
		raw := c.QueryParam(param)
		if raw == "" {
			return "", nil
		}
		v, err := strconv.ParseFloat(raw, 64)
		if err != nil {
			return "", fmt.Errorf("invalid %s", param)
		}
		return strconv.FormatFloat(v, 'f', -1, 64), nil
	}
	var err error
	if f.AmountMin, err = parseAmount("amount_min"); err != nil {
		return f, err
	}
	if f.AmountMax, err = parseAmount("amount_max"); err != nil {
		return f, err
	}
	if f.AmountMin != "" && f.AmountMax != "" {
		min, _ := strconv.ParseFloat(f.AmountMin, 64)
		max, _ := strconv.ParseFloat(f.AmountMax, 64)
		if min > max {
			return f, fmt.Errorf("amount_min must be at most amount_max")
		}
	}

	if raw := c.QueryParam("direction"); raw != "" {
		switch raw {
		case "credit":
			f.Direction = "CRDT"
		case "debit":
			f.Direction = "DBIT"
		default:
			return f, fmt.Errorf("unsupported direction")
		}
	}

	if raw := c.QueryParam("reported"); raw != "" {
		switch raw {
		case "true":
			v := true
			f.Reported = &v
		case "false":
			v := false
			f.Reported = &v
		default:
			return f, fmt.Errorf("unsupported reported value")
		}
	}

	return f, nil
}

// appendExpensesFilters appends every active filter predicate, fully
// parameterized. Shared by GetExpensesPage and ExportExpenses so the two
// can never disagree about what a filter means.
func appendExpensesFilters(where string, args []any, f expensesFilters) (string, []any) {
	if len(f.Categories) > 0 {
		ors := make([]string, len(f.Categories))
		for i, cat := range f.Categories {
			ors[i] = fmt.Sprintf("t.category = $%d", len(args)+1)
			args = append(args, cat)
		}
		where += " AND (" + strings.Join(ors, " OR ") + ")"
	}
	if f.Query != "" {
		like := "%" + strings.NewReplacer(`\`, `\\`, "%", `\%`, "_", `\_`).Replace(f.Query) + "%"
		where += fmt.Sprintf(" AND (t.counterparty_name ILIKE $%d OR t.clean_merchant_name ILIKE $%d)", len(args)+1, len(args)+2)
		args = append(args, like, like)
	}
	if f.DateFrom != "" {
		where += fmt.Sprintf(" AND t.booking_date >= $%d::date", len(args)+1)
		args = append(args, f.DateFrom)
	}
	if f.DateTo != "" {
		where += fmt.Sprintf(" AND t.booking_date <= $%d::date", len(args)+1)
		args = append(args, f.DateTo)
	}
	if f.AmountMin != "" {
		where += fmt.Sprintf(" AND t.amount >= $%d::numeric", len(args)+1)
		args = append(args, f.AmountMin)
	}
	if f.AmountMax != "" {
		where += fmt.Sprintf(" AND t.amount <= $%d::numeric", len(args)+1)
		args = append(args, f.AmountMax)
	}
	if f.Direction != "" {
		where += fmt.Sprintf(" AND t.credit_debit = $%d", len(args)+1)
		args = append(args, f.Direction)
	}
	if f.Reported != nil {
		if *f.Reported {
			where += " AND EXISTS(SELECT 1 FROM transaction_reports r WHERE r.transaction_id = t.id)"
		} else {
			where += " AND NOT EXISTS(SELECT 1 FROM transaction_reports r WHERE r.transaction_id = t.id)"
		}
	}
	return where, args
}

type expensesPageResponse struct {
	Transactions []expenseTransaction `json:"transactions"`
	NextCursor   *string              `json:"next_cursor"`
}

const expensesSelectColumns = `t.id, COALESCE(ba.name, ''), t.booking_date, t.amount, t.currency,
	       t.credit_debit, COALESCE(t.counterparty_name, ''), COALESCE(t.description, ''),
	       t.status, t.transaction_id, t.balance_after_amount, t.balance_after_currency,
	       t.debtor_iban, t.creditor_iban, t.category, t.clean_merchant_name, t.created_at,
	       t.category_manual, t.clean_merchant_name_manual,
	       EXISTS(SELECT 1 FROM transaction_reports r WHERE r.transaction_id = t.id)`

const expensesFromClause = `FROM bank_transactions t
	JOIN bank_accounts ba ON ba.id = t.account_id
	JOIN bank_connections bc ON bc.id = ba.connection_id`

type scannedExpenseRow struct {
	tx      expenseTransaction
	sortKey sql.NullString
}

// scanExpenseRows scans every row of `rows`, which must have been
// produced by a query selecting expensesSelectColumns plus one trailing
// `<sort column>::text AS sort_key` column - shared by GetExpensesPage
// (which needs sortKey to mint the next cursor) and ExportExpenses
// (which ignores it) so the two never disagree on column scanning.
func scanExpenseRows(rows *sql.Rows) []scannedExpenseRow {
	var scanned []scannedExpenseRow
	for rows.Next() {
		var r scannedExpenseRow
		var bookingDate sql.NullTime
		var createdAt time.Time
		var status, transactionID, balanceAmount, balanceCurrency, debtorIBAN, creditorIBAN, category, cleanName sql.NullString
		if err := rows.Scan(
			&r.tx.ID, &r.tx.AccountName, &bookingDate, &r.tx.Amount, &r.tx.Currency,
			&r.tx.CreditDebit, &r.tx.Counterparty, &r.tx.Description,
			&status, &transactionID, &balanceAmount, &balanceCurrency, &debtorIBAN, &creditorIBAN,
			&category, &cleanName, &createdAt, &r.tx.CategoryManual, &r.tx.CleanMerchantNameManual,
			&r.tx.Reported, &r.sortKey,
		); err != nil {
			log.Println("Error scanning expense row:", err)
			continue
		}
		if bookingDate.Valid {
			s := bookingDate.Time.Format("2006-01-02")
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
	return scanned
}

// GetExpensesPage - GET /bank/expenses?cursor= - wrapped in requireAuth.
// Cursor-paginated, sortable, filterable list, separate from the
// unpaginated GET /bank/transactions used by the small Settings preview
// table.
func (s *Service) GetExpensesPage(c *echo.Context) error {
	userID := auth.UserIDFromContext(c)

	sort, dir, err := parseSort(c)
	if err != nil {
		return c.JSON(400, err.Error())
	}
	limit, err := parseLimit(c)
	if err != nil {
		return c.JSON(400, err.Error())
	}
	filters, err := parseExpensesFilters(c)
	if err != nil {
		return c.JSON(400, err.Error())
	}

	var cursor *expensesCursor
	if raw := c.QueryParam("cursor"); raw != "" {
		decoded, err := decodeCursor(raw)
		if err != nil {
			return c.JSON(400, "invalid cursor")
		}
		// A cursor only makes sense against the sort it was minted
		// from - changing sort/dir must start a fresh first page, never
		// reinterpret a stale cursor against a different ordering.
		if decoded.Field != sort || decoded.Dir != dir {
			return c.JSON(400, "cursor does not match current sort")
		}
		cursor = decoded
	}

	spec := sortSpecs[sort]
	args := []any{userID}
	where := "bc.user_id = $1"
	where, args = appendExpensesFilters(where, args, filters)
	if cursor != nil {
		pred, curArgs := buildCursorPredicate(spec, dir, cursor, len(args)+1)
		where += " AND " + pred
		args = append(args, curArgs...)
	}

	dirSQL := "DESC"
	if dir == dirAsc {
		dirSQL = "ASC"
	}
	args = append(args, limit+1)
	query := fmt.Sprintf(`
		SELECT %s, %s::text AS sort_key
		%s
		WHERE %s
		ORDER BY %s %s NULLS LAST, t.id %s
		LIMIT $%d`, expensesSelectColumns, spec.column, expensesFromClause, where, spec.column, dirSQL, dirSQL, len(args))

	rows, err := s.DB.Query(query, args...)
	if err != nil {
		log.Println("Error querying expenses page:", err)
		return c.JSON(500, "internal server error")
	}
	defer rows.Close()
	scanned := scanExpenseRows(rows)

	resp := expensesPageResponse{Transactions: []expenseTransaction{}}
	hasMore := len(scanned) > limit
	if hasMore {
		scanned = scanned[:limit]
	}
	for _, r := range scanned {
		resp.Transactions = append(resp.Transactions, r.tx)
	}
	if hasMore && len(scanned) > 0 {
		last := scanned[len(scanned)-1]
		next := encodeCursor(expensesCursor{
			Field:    sort,
			Dir:      dir,
			HasValue: last.sortKey.Valid,
			Value:    stringPtrIfValid(last.sortKey),
			ID:       last.tx.ID,
		})
		resp.NextCursor = &next
	}

	return c.JSON(200, resp)
}

func stringPtrIfValid(s sql.NullString) *string {
	if !s.Valid {
		return nil
	}
	v := s.String
	return &v
}

type expensesExportResponse struct {
	Transactions []expenseTransaction `json:"transactions"`
}

// ExportExpenses - GET /bank/expenses/export - wrapped in requireAuth.
// Same filters as GetExpensesPage (via the shared appendExpensesFilters)
// but unpaginated, so a CSV export always reflects the complete filtered
// set rather than whatever pages happen to be loaded client-side.
// Chronological order regardless of the on-screen sort - export order
// isn't a meaningful concept to expose per-sort the way on-screen
// ordering is.
func (s *Service) ExportExpenses(c *echo.Context) error {
	userID := auth.UserIDFromContext(c)

	filters, err := parseExpensesFilters(c)
	if err != nil {
		return c.JSON(400, err.Error())
	}

	args := []any{userID}
	where := "bc.user_id = $1"
	where, args = appendExpensesFilters(where, args, filters)
	args = append(args, exportRowCap)

	query := fmt.Sprintf(`
		SELECT %s, t.booking_date::text AS sort_key
		%s
		WHERE %s
		ORDER BY t.booking_date DESC NULLS LAST, t.id DESC
		LIMIT $%d`, expensesSelectColumns, expensesFromClause, where, len(args))

	rows, err := s.DB.Query(query, args...)
	if err != nil {
		log.Println("Error querying expenses export:", err)
		return c.JSON(500, "internal server error")
	}
	defer rows.Close()
	scanned := scanExpenseRows(rows)

	resp := expensesExportResponse{Transactions: []expenseTransaction{}}
	for _, r := range scanned {
		resp.Transactions = append(resp.Transactions, r.tx)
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

// currentBalance approximates a user's balance from each account's most
// recent synced balance_after_amount (no live-balance API call, only
// transactions are pulled), summed across accounts.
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

// balanceAtMonthStart approximates the summed balance as of the start of
// the current month, for GetExpensesSummary's "change this month" delta.
// Per account: the latest balance strictly before the cutoff, or - if the
// account has no snapshot that old - its earliest known balance, so a
// freshly connected account contributes 0 rather than a fake swing.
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
	// comparison instead of a partial month vs. a full one.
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

	// Average of the last up to 6 complete months (current month excluded)
	// so "safe to spend" reflects a typical month. avgWindowMonths is how
	// many actually have data, surfaced so the tooltip is honest about
	// the sample size.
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

	// Full balance history, not windowed like the spend trend - cheap and
	// more informative to show everything synced.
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
