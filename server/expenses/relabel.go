package expenses

import (
	"database/sql"
	"errors"
	"log"
	"strconv"
	"strings"

	"github.com/devnyxie/relorum/auth"
	"github.com/devnyxie/relorum/labels"
	"github.com/devnyxie/relorum/merchants"
	"github.com/google/uuid"
	"github.com/labstack/echo/v5"
)

// The similar payments listed per request, as the list scrolls.
const similarPageSize = 50

type updateTransactionRequest struct {
	Category *string `json:"category"`
	Title    *string `json:"title"`
	// The similar payments that take the label too; none is this one only.
	Scope *struct {
		Match labels.Match `json:"match"`
		// Picked out of the match, and hand-labelled ones picked anyway.
		Exclude   []uuid.UUID `json:"exclude"`
		Overwrite []uuid.UUID `json:"overwrite"`
		Future    bool        `json:"future"`
	} `json:"scope"`
}

// UpdateTransaction - PATCH /bank/transactions/:id - wrapped in
// requireAuth. Relabels the transaction, and the similar payments its
// scope reaches.
func (s *Service) UpdateTransaction(c *echo.Context) error {
	userID := auth.UserIDFromContext(c)
	txID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(404, "transaction not found")
	}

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
	scope := labels.Scope{Match: labels.MatchOne}
	if req.Scope != nil {
		if !req.Scope.Match.Valid() {
			return c.JSON(400, "unsupported match")
		}
		scope = labels.Scope{
			Match:     req.Scope.Match,
			Exclude:   req.Scope.Exclude,
			Overwrite: req.Scope.Overwrite,
			Future:    req.Scope.Future && req.Scope.Match != labels.MatchOne,
		}
	}

	res, err := s.EditTransaction(userID, txID, labels.Edit{Category: req.Category, Title: req.Title}, scope)
	switch {
	case errors.Is(err, labels.ErrNotFound):
		return c.JSON(404, "transaction not found")
	case errors.Is(err, labels.ErrNoPayee):
		return c.JSON(400, "this transaction has no similar payments")
	case err != nil:
		log.Println("Error updating transaction:", err)
		return c.JSON(500, "internal server error")
	}
	return c.JSON(200, res)
}

// EditTransaction relabels txID as labels.Relabel does. A category fix
// on a bank's transaction is also recorded in category_corrections for
// review, if the user opted in; it's never shared on its own, and a title
// is a personal label, never shared.
func (s *Service) EditTransaction(userID, txID uuid.UUID, edit labels.Edit, scope labels.Scope) (labels.Result, error) {
	res, err := labels.Relabel(s.DB, userID, txID, edit, scope)
	if err != nil || edit.Category == nil {
		return res, err
	}
	var counterparty, description sql.NullString
	var share bool
	err = s.DB.QueryRow(
		`SELECT t.counterparty_name, t.description, u.share_categorization_corrections
		 FROM transactions t JOIN users u ON u.id = $2
		 WHERE t.id = $1 AND t.account_kind = 'bank'`,
		txID, userID,
	).Scan(&counterparty, &description, &share)
	if err == sql.ErrNoRows || (err == nil && !share) {
		return res, nil
	}
	if err == nil {
		_, err = s.DB.Exec(
			"INSERT INTO category_corrections (user_id, counterparty_name, description, category) VALUES ($1, $2, $3, $4)",
			userID, counterparty.String, description, *edit.Category,
		)
	}
	if err != nil {
		log.Println("Error recording category correction:", err)
	}
	return res, nil
}

// GetSimilar - GET /bank/transactions/:id/similar - wrapped in
// requireAuth. How an edit of the transaction could reach its similar
// payments.
func (s *Service) GetSimilar(c *echo.Context) error {
	userID := auth.UserIDFromContext(c)
	txID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(404, "transaction not found")
	}
	similar, err := labels.FindSimilar(s.DB, userID, txID)
	if errors.Is(err, labels.ErrNotFound) {
		return c.JSON(404, "transaction not found")
	}
	if err != nil {
		log.Println("Error finding similar transactions:", err)
		return c.JSON(500, "internal server error")
	}
	return c.JSON(200, similar)
}

type similarPage struct {
	Transactions []expenseTransaction `json:"transactions"`
	HasMore      bool                 `json:"has_more"`
}

// GetSimilarTransactions - GET /bank/transactions/:id/similar/:match?offset=
// - wrapped in requireAuth. A page of the payments the match takes besides
// the transaction, newest first.
func (s *Service) GetSimilarTransactions(c *echo.Context) error {
	userID := auth.UserIDFromContext(c)
	txID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(404, "transaction not found")
	}
	match := labels.Match(c.Param("match"))
	if !match.Valid() {
		return c.JSON(400, "unsupported match")
	}
	offset, err := strconv.Atoi(c.QueryParamOr("offset", "0"))
	if err != nil || offset < 0 {
		return c.JSON(400, "invalid offset")
	}
	ids, err := labels.SimilarIDs(s.DB, userID, txID, match, similarPageSize+1, offset)
	switch {
	case errors.Is(err, labels.ErrNotFound):
		return c.JSON(404, "transaction not found")
	case errors.Is(err, labels.ErrNoPayee):
		return c.JSON(400, "this transaction has no similar payments")
	case err != nil:
		log.Println("Error listing similar transactions:", err)
		return c.JSON(500, "internal server error")
	}
	page := similarPage{Transactions: []expenseTransaction{}, HasMore: len(ids) > similarPageSize}
	if page.HasMore {
		ids = ids[:similarPageSize]
	}
	if len(ids) > 0 {
		rows, err := s.DB.Query(
			`SELECT `+expensesSelectColumns+`, NULL::text, NULL::text `+expensesFromClause+`
			 WHERE t.id = ANY($1::uuid[]) ORDER BY t.booking_date DESC NULLS LAST, t.id`,
			uuidStrings(ids),
		)
		if err != nil {
			log.Println("Error loading similar transactions:", err)
			return c.JSON(500, "internal server error")
		}
		defer rows.Close()
		for _, r := range scanExpenseRows(rows) {
			page.Transactions = append(page.Transactions, r.tx)
		}
	}
	return c.JSON(200, page)
}
