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
	"github.com/devnyxie/relorum/goals"
	"github.com/devnyxie/relorum/merchants"
	"github.com/devnyxie/relorum/moneyfmt"
	"github.com/devnyxie/relorum/payments"
	"github.com/devnyxie/relorum/user"
	"github.com/google/uuid"
	"github.com/labstack/echo/v5"
)

type Service struct {
	DB       *sql.DB
	Goals    *goals.Service
	FSQ      *fsq.Service
	Payments *payments.Service
}

func NewService(db *sql.DB, goalsSvc *goals.Service, fsqSvc *fsq.Service, paymentsSvc *payments.Service) *Service {
	return &Service{DB: db, Goals: goalsSvc, FSQ: fsqSvc, Payments: paymentsSvc}
}

const defaultExpensesPageSize = 50

// allowedExpensesPageSizes backs the page-size selector in the expenses
// table UI - an allowlist (not an arbitrary client-supplied int) so a
// request can never force an unbounded LIMIT.
var allowedExpensesPageSizes = map[int]bool{25: true, 50: true, 100: true, 200: true}

// exportRowCap is a safety net, not a feature limit - CSV export has no
// pagination, so this bounds worst-case query cost if filters are broad.
const exportRowCap = 20000

const maxTransactionTitleLength = 120

type updateTransactionRequest struct {
	Category *string `json:"category"`
	Title    *string `json:"title"`
	// Defaults to true: a series-wide edit is what users want for recurring
	// payments, so only an explicit false narrows it to this one row.
	ApplyToSeries *bool `json:"apply_to_series"`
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

	var seriesID uuid.NullUUID
	var counterparty, description sql.NullString
	err := s.DB.QueryRow(
		`SELECT t.series_id, t.counterparty_name, t.description FROM bank_transactions t
		 WHERE t.id=$1 AND t.account_id IN (
		   SELECT ba.id FROM bank_accounts ba
		   JOIN bank_connections bc ON bc.id = ba.connection_id
		   WHERE bc.user_id = $2
		 )`,
		txID, userID,
	).Scan(&seriesID, &counterparty, &description)
	if err == sql.ErrNoRows {
		return c.JSON(404, "transaction not found")
	}
	if err != nil {
		log.Println("Error loading transaction:", err)
		return c.JSON(500, "internal server error")
	}

	applyToSeries := req.ApplyToSeries == nil || *req.ApplyToSeries

	if seriesID.Valid {
		var trackedItemID uuid.NullUUID
		var trackedItemName sql.NullString
		if err := s.DB.QueryRow(
			`SELECT ti.id, ti.name FROM item_rules r JOIN tracked_items ti ON ti.id = r.item_id WHERE r.series_id=$1`,
			seriesID.UUID,
		).Scan(&trackedItemID, &trackedItemName); err != nil && err != sql.ErrNoRows {
			log.Println("Error checking tracked item link:", err)
			return c.JSON(500, "internal server error")
		}

		// A tracked item's name is the canonical one, whatever the scope - the
		// client redirects title edits to the item (see TransactionDetailDialog);
		// this is a defensive guard, not the primary UX path.
		if trackedItemID.Valid && req.Title != nil {
			return c.JSON(409, map[string]any{
				"error":           "tracked_by_item",
				"trackedItemId":   trackedItemID.UUID,
				"trackedItemName": trackedItemName.String,
			})
		}
	}

	// A series-wide edit relabels every transaction already in the cluster
	// and, via AttachTransactionToSeries, every future one too.
	if seriesID.Valid && applyToSeries {
		if err := s.Payments.UpdateSeriesFields(seriesID.UUID, req.Category, req.Title); err != nil {
			log.Println("Error updating series fields:", err)
			return c.JSON(500, "internal server error")
		}
	} else {
		if _, err := s.DB.Exec(
			`UPDATE bank_transactions t SET
			   category = COALESCE($1, t.category),
			   category_manual = CASE WHEN $1::text IS NOT NULL THEN true ELSE t.category_manual END,
			   clean_merchant_name = COALESCE($2, t.clean_merchant_name),
			   clean_merchant_name_manual = CASE WHEN $2::text IS NOT NULL THEN true ELSE t.clean_merchant_name_manual END
			 WHERE t.id=$3 AND t.account_id IN (
			   SELECT ba.id FROM bank_accounts ba
			   JOIN bank_connections bc ON bc.id = ba.connection_id
			   WHERE bc.user_id = $4
			 )`,
			req.Category, req.Title, txID, userID,
		); err != nil {
			log.Println("Error updating transaction:", err)
			return c.JSON(500, "internal server error")
		}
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

var reportReasons = map[string]bool{
	"wrong_merchant": true,
	"wrong_category": true,
	"not_a_merchant": true,
	"other":          true,
}

const maxReportNoteLength = 500

type reportTransactionRequest struct {
	Reason            string  `json:"reason"`
	Note              *string `json:"note"`
	SuggestedTitle    *string `json:"suggested_title"`
	SuggestedCategory *string `json:"suggested_category"`
}

// trimmedOrNil drops blank optional text so it's stored as NULL.
func trimmedOrNil(v *string) *string {
	if v == nil {
		return nil
	}
	t := strings.TrimSpace(*v)
	if t == "" {
		return nil
	}
	return &t
}

// ReportTransaction - POST /bank/transactions/:id/report - wrapped in
// requireAuth. Snapshots the transaction as the app showed it into
// transaction_reports, next to the reporter's reason, note and suggested
// fix, for reviewing merchant seeding. One report per transaction.
func (s *Service) ReportTransaction(c *echo.Context) error {
	userID := auth.UserIDFromContext(c)
	txID := c.Param("id")

	var req reportTransactionRequest
	if err := c.Bind(&req); err != nil {
		return c.JSON(400, "invalid request body")
	}
	if !reportReasons[req.Reason] {
		return c.JSON(400, "unsupported reason")
	}
	note := trimmedOrNil(req.Note)
	if note != nil && len([]rune(*note)) > maxReportNoteLength {
		return c.JSON(400, "note is too long")
	}
	title := trimmedOrNil(req.SuggestedTitle)
	if title != nil && len(*title) > maxTransactionTitleLength {
		return c.JSON(400, "title is too long")
	}
	category := trimmedOrNil(req.SuggestedCategory)
	if category != nil && !merchants.AllowedEditCategories[*category] {
		return c.JSON(400, "unsupported category")
	}

	_, err := s.DB.Exec(
		`INSERT INTO transaction_reports (user_id, transaction_id, counterparty_name, description, category, amount, currency,
		   reason, note, suggested_title, suggested_category)
		 SELECT $1, t.id, t.counterparty_name, t.description, t.category, t.amount, t.currency, $3, $4, $5, $6
		 FROM bank_transactions t
		 JOIN bank_accounts ba ON ba.id = t.account_id
		 JOIN bank_connections bc ON bc.id = ba.connection_id
		 WHERE t.id = $2 AND bc.user_id = $1
		 ON CONFLICT (transaction_id) DO NOTHING`,
		userID, txID, req.Reason, note, title, category,
	)
	if err != nil {
		log.Println("Error reporting transaction:", err)
		return c.JSON(500, "internal server error")
	}
	return c.JSON(200, map[string]bool{"reported": true})
}

type expenseTransaction struct {
	ID                      uuid.UUID  `json:"id"`
	AccountID               uuid.UUID  `json:"account_id"`
	AccountName             string     `json:"account_name"`
	BankName                string     `json:"bank_name"`
	BookingDate             *string    `json:"booking_date"`
	Amount                  string     `json:"amount"`
	Currency                string     `json:"currency"`
	CreditDebit             string     `json:"credit_debit"`
	Counterparty            string     `json:"counterparty_name"`
	Description             string     `json:"description"`
	Status                  *string    `json:"status"`
	TransactionID           *string    `json:"transaction_id"`
	BalanceAfterAmount      *string    `json:"balance_after_amount"`
	BalanceAfterCurrency    *string    `json:"balance_after_currency"`
	DebtorIBAN              *string    `json:"debtor_iban"`
	CreditorIBAN            *string    `json:"creditor_iban"`
	Category                *string    `json:"category"`
	CleanMerchantName       *string    `json:"clean_merchant_name"`
	CategoryManual          bool       `json:"category_manual"`
	CleanMerchantNameManual bool       `json:"clean_merchant_name_manual"`
	Reported                bool       `json:"reported"`
	SeriesID                *uuid.UUID `json:"series_id"`
	SeriesSize              int        `json:"series_size"`
	TrackedItemID           *uuid.UUID `json:"tracked_item_id"`
	TrackedItemName         *string    `json:"tracked_item_name"`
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
	// tie, if set, is a second trusted sort expression ordered in the same
	// direction between `column` and the id tiebreak - the date sort uses
	// it for the true within-day order (bank_transactions.day_seq).
	tie     string
	tieCast string
}

// balance-after is deliberately absent - it's a running total whose
// meaning depends entirely on chronological order, not a property of the
// row, so sorting by it would produce a column of numbers with no
// coherent interpretation. The frontend hides that column outside the
// default date sort for the same reason.
var sortSpecs = map[sortField]sortSpec{
	sortDate:     {column: "t.booking_date", cast: "date", nullable: true, tie: "COALESCE(t.day_seq, 0)", tieCast: "integer"},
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
	Tie      *string   `json:"t,omitempty"` // last row's spec.tie value, when the sort has one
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

// buildCursorPredicate is the keyset predicate for whatever sort field and
// direction is active: rows strictly after the cursor in the ordering
// (column, then spec.tie if the sort has one, then t.id). NULLs sort last
// regardless of direction (see the explicit NULLS LAST in the ORDER BY this
// pairs with), so a cursor minted from a non-null row must also match the
// remaining NULL rows once it runs out of non-null ones, and a cursor
// already inside the NULL tail only compares the trailing keys.
func buildCursorPredicate(spec sortSpec, dir sortDir, cur *expensesCursor, argN int) (string, []any) {
	op := "<"
	if dir == dirAsc {
		op = ">"
	}
	var args []any
	next := func(v any) int {
		args = append(args, v)
		return argN + len(args) - 1
	}

	// after(...) compares the trailing keys, given a cursor row that tied
	// on every key before them.
	after := func() string {
		if spec.tie == "" {
			return fmt.Sprintf("t.id %s $%d", op, next(cur.ID))
		}
		tieArg := next(*cur.Tie)
		return fmt.Sprintf("(%s %s $%d::%s OR (%s = $%d::%s AND t.id %s $%d))",
			spec.tie, op, tieArg, spec.tieCast, spec.tie, tieArg, spec.tieCast, op, next(cur.ID))
	}

	if !spec.nullable || cur.HasValue {
		valArg := next(*cur.Value)
		cast := fmt.Sprintf("$%d::%s", valArg, spec.cast)
		pred := fmt.Sprintf("(%s %s %s OR (%s = %s AND %s))", spec.column, op, cast, spec.column, cast, after())
		if spec.nullable {
			pred = fmt.Sprintf("((%s IS NOT NULL AND %s) OR %s IS NULL)", spec.column, pred, spec.column)
		}
		return pred, args
	}
	return fmt.Sprintf("(%s IS NULL AND %s)", spec.column, after()), args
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
	Accounts   []uuid.UUID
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

	for _, raw := range c.QueryParams()["account"] {
		id, err := uuid.Parse(raw)
		if err != nil {
			return f, fmt.Errorf("invalid account")
		}
		f.Accounts = append(f.Accounts, id)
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
	if len(f.Accounts) > 0 {
		where += fmt.Sprintf(" AND t.account_id = ANY($%d)", len(args)+1)
		args = append(args, f.Accounts)
	}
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
		// ti (tracked_items) is already LEFT JOINed in expensesFromClause for
		// the series_id/tracked_item_id columns - matching its name here too
		// means searching "rent" finds the transaction even though its own
		// clean_merchant_name still says "Autopay" until the series gets
		// renamed (see UpdateTransaction/UpdateSeriesFields).
		where += fmt.Sprintf(
			" AND (t.counterparty_name ILIKE $%d OR t.clean_merchant_name ILIKE $%d OR ti.name ILIKE $%d)",
			len(args)+1, len(args)+2, len(args)+3,
		)
		args = append(args, like, like, like)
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

const expensesSelectColumns = `t.id, ba.id, COALESCE(ba.name, ''), bc.aspsp_name, t.booking_date, t.amount, t.currency,
	       t.credit_debit, COALESCE(t.counterparty_name, ''), COALESCE(t.description, ''),
	       t.status, t.transaction_id, t.balance_after_amount, t.balance_after_currency,
	       t.debtor_iban, t.creditor_iban, t.category, t.clean_merchant_name, t.created_at,
	       t.category_manual, t.clean_merchant_name_manual,
	       EXISTS(SELECT 1 FROM transaction_reports r WHERE r.transaction_id = t.id),
	       t.series_id, ti.id, ti.name,
	       (SELECT count(*) FROM bank_transactions st WHERE st.series_id = t.series_id)`

// The item join surfaces, per row, which tracked item (e.g. "Rent") owns
// this charge, if any - see 00034_items_own_charges.sql.
const expensesFromClause = `FROM bank_transactions t
	JOIN bank_accounts ba ON ba.id = t.account_id
	JOIN bank_connections bc ON bc.id = ba.connection_id
	LEFT JOIN item_events ie ON ie.transaction_id = t.id
	LEFT JOIN tracked_items ti ON ti.id = ie.item_id`

type scannedExpenseRow struct {
	tx      expenseTransaction
	sortKey sql.NullString
	tieKey  sql.NullString
}

// scanExpenseRows scans every row of `rows`, which must have been
// produced by a query selecting expensesSelectColumns plus two trailing
// columns, `<sort column>::text AS sort_key` and `<tie>::text AS tie_key` - shared by GetExpensesPage
// (which needs sortKey to mint the next cursor) and ExportExpenses
// (which ignores it) so the two never disagree on column scanning.
func scanExpenseRows(rows *sql.Rows) []scannedExpenseRow {
	var scanned []scannedExpenseRow
	for rows.Next() {
		var r scannedExpenseRow
		var bookingDate sql.NullTime
		var createdAt time.Time
		var status, transactionID, balanceAmount, balanceCurrency, debtorIBAN, creditorIBAN, category, cleanName sql.NullString
		var seriesID, trackedItemID uuid.NullUUID
		var trackedItemName sql.NullString
		if err := rows.Scan(
			&r.tx.ID, &r.tx.AccountID, &r.tx.AccountName, &r.tx.BankName, &bookingDate, &r.tx.Amount, &r.tx.Currency,
			&r.tx.CreditDebit, &r.tx.Counterparty, &r.tx.Description,
			&status, &transactionID, &balanceAmount, &balanceCurrency, &debtorIBAN, &creditorIBAN,
			&category, &cleanName, &createdAt, &r.tx.CategoryManual, &r.tx.CleanMerchantNameManual,
			&r.tx.Reported, &seriesID, &trackedItemID, &trackedItemName, &r.tx.SeriesSize,
			&r.sortKey, &r.tieKey,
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
		if seriesID.Valid {
			r.tx.SeriesID = &seriesID.UUID
		}
		if trackedItemID.Valid {
			r.tx.TrackedItemID = &trackedItemID.UUID
		}
		if trackedItemName.Valid {
			r.tx.TrackedItemName = &trackedItemName.String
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
		if sortSpecs[sort].tie != "" && decoded.Tie == nil {
			return c.JSON(400, "invalid cursor")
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
	tieSelect, tieOrder := "NULL::text", ""
	if spec.tie != "" {
		tieSelect = spec.tie + "::text"
		tieOrder = spec.tie + " " + dirSQL + ", "
	}
	query := fmt.Sprintf(`
		SELECT %s, %s::text AS sort_key, %s AS tie_key
		%s
		WHERE %s
		ORDER BY %s %s NULLS LAST, %st.id %s
		LIMIT $%d`, expensesSelectColumns, spec.column, tieSelect, expensesFromClause, where, spec.column, dirSQL, tieOrder, dirSQL, len(args))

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
			Tie:      stringPtrIfValid(last.tieKey),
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
		SELECT %s, t.booking_date::text AS sort_key, NULL::text AS tie_key
		%s
		WHERE %s
		ORDER BY t.booking_date DESC NULLS LAST, COALESCE(t.day_seq, 0) DESC, t.id DESC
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
	ThisMonthSpend string   `json:"this_month_spend"`
	SpendChangePct *float64 `json:"spend_change_percent"`
	CurrentBalance string   `json:"current_balance"`
	PendingAmount  string   `json:"pending_amount"`
	// GoalsReserve is the total across every non-completed goal (see
	// server/goals) - per-goal detail lives in GET /users/me/goals, not
	// here.
	GoalsReserve          string              `json:"goals_reserve"`
	Flexible              *flexibleResponse   `json:"flexible"`
	Currency              string              `json:"currency"`
	ExcludedAccounts      int                 `json:"excluded_accounts"`
	HasTransactions       bool                `json:"has_transactions"`
	MonthTransactionCount int                 `json:"month_transaction_count"`
	ByCategory            []categoryAmount    `json:"by_category"`
	MonthlyTrend          []monthlyTrendPoint `json:"monthly_trend"`
	BalanceHistory        []balancePoint      `json:"balance_history"`
}

// GetExpensesSummary - GET /bank/expenses/summary - wrapped in requireAuth
// (see main.go). The computation itself lives in computeExpensesSummary
// (summary.go), independent of echo.Context - this handler is just:
// extract userID, call it, map the typed result to JSON.
func (s *Service) GetExpensesSummary(c *echo.Context) error {
	userID := auth.UserIDFromContext(c)

	summary, err := s.computeExpensesSummary(userID, time.Now().In(user.Location(s.DB, userID)))
	if err != nil {
		log.Println("Error computing expenses summary:", err)
		return c.JSON(500, "internal server error")
	}

	return c.JSON(200, expensesSummaryResponse{
		ThisMonthSpend:        moneyfmt.FormatAmount(summary.ThisMonthSpend),
		SpendChangePct:        summary.SpendChangePct,
		CurrentBalance:        moneyfmt.FormatAmount(summary.CurrentBalance),
		PendingAmount:         moneyfmt.FormatAmount(summary.PendingAmount),
		GoalsReserve:          moneyfmt.FormatAmount(summary.GoalsReserve),
		Flexible:              newFlexibleResponse(summary.Flexible),
		Currency:              summary.Currency,
		ExcludedAccounts:      summary.ExcludedAccounts,
		HasTransactions:       summary.HasTransactions,
		MonthTransactionCount: summary.MonthTransactionCount,
		ByCategory:            summary.ByCategory,
		MonthlyTrend:          summary.MonthlyTrend,
		BalanceHistory:        summary.BalanceHistory,
	})
}
