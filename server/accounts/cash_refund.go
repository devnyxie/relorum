package accounts

import (
	"database/sql"
	"errors"

	"github.com/devnyxie/relorum/auth"
	"github.com/devnyxie/relorum/refunds"
	"github.com/devnyxie/relorum/user"
	"github.com/google/uuid"
	"github.com/labstack/echo/v5"
)

// CashRefundInput is a purchase paid back in cash. Into a manual account,
// it's logged there as money in; with none, only the purchase shrinks.
type CashRefundInput struct {
	AccountID *uuid.UUID `json:"account_id"`
	Amount    float64    `json:"amount"`
	Date      string     `json:"date"`
}

// RefundInCash logs the money and links it to the purchase together. The
// date decides whether the account's last stated balance already holds it
// (balance.ManualAdjustments), as with anything logged by hand.
func (s *Service) RefundInCash(userID, purchaseID uuid.UUID, in CashRefundInput) error {
	var title string
	var category *string
	err := s.DB.QueryRow(
		`SELECT COALESCE(NULLIF(t.clean_merchant_name, ''), NULLIF(t.counterparty_name, ''), 'Purchase'), t.category
		 FROM transactions t JOIN accounts a ON a.id = t.account_id
		 WHERE t.id = $1 AND a.user_id = $2`,
		purchaseID, userID,
	).Scan(&title, &category)
	if errors.Is(err, sql.ErrNoRows) {
		return refunds.ErrNotFound
	}
	if err != nil {
		return err
	}
	const suffix = " (paid back)"
	if r := []rune(title); len(r) > maxTitleLength-len(suffix) {
		title = string(r[:maxTitleLength-len(suffix)])
	}
	logged := TransactionInput{Direction: "in", Amount: in.Amount, Date: in.Date, Title: title + suffix, Category: category}
	v, err := logged.validate(user.Today(s.DB, userID))
	if err != nil {
		return err
	}
	if in.AccountID == nil {
		return refunds.NewService(s.DB).AddUntracked(userID, purchaseID, v.amount, v.date)
	}
	return s.inManual(userID, *in.AccountID, func(tx *sql.Tx) error {
		id := uuid.New()
		if err := insertLogged(tx, id, *in.AccountID, v); err != nil {
			return err
		}
		return refunds.LinkLogged(tx, userID, id, purchaseID)
	})
}

// CreateCashRefund - POST /transactions/:id/cash-refunds - wrapped in
// requireAuth.
func (s *Service) CreateCashRefund(c *echo.Context) error {
	id, ok := accountID(c)
	if !ok {
		return c.JSON(404, errTxNotFound.Error())
	}
	var in CashRefundInput
	if err := c.Bind(&in); err != nil {
		return c.JSON(400, "invalid request body")
	}
	if err := s.RefundInCash(auth.UserIDFromContext(c), id, in); err != nil {
		if status, ok := refunds.Status(err); ok {
			return c.JSON(status, err.Error())
		}
		return transactionError(c, err)
	}
	return c.NoContent(204)
}
