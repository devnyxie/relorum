package main

// HTTP layer for what an item owns at the bank (see server/items/charges.go
// and 00034_items_own_charges.sql): the payees it can be added from, the
// rules it follows, and charges put on it by hand.

import (
	"encoding/json"
	"errors"
	"log"

	"github.com/devnyxie/relorum/items"
	"github.com/devnyxie/relorum/payments"
	"github.com/google/uuid"
	"github.com/labstack/echo/v5"
)

// GET /items/bank-payees - wrapped in requireAuth.
func (a *App) getBankPayees(c *echo.Context) error {
	userID := userIDFromContext(c)
	payees, err := payments.BankPayees(a.DB, userID, a.userToday(userID))
	if err != nil {
		log.Println("Error loading bank payees:", err)
		return c.JSON(500, "internal server error")
	}
	if payees == nil {
		payees = []payments.Payee{}
	}
	return c.JSON(200, payees)
}

// GET /items/bank-payees/bills/:seriesId - wrapped in requireAuth.
func (a *App) getBankBillPick(c *echo.Context) error {
	userID := userIDFromContext(c)
	seriesID, err := uuid.Parse(c.Param("seriesId"))
	if err != nil {
		return c.JSON(400, "invalid payment series id")
	}
	pick, err := payments.BankBillPick(a.DB, userID, seriesID, a.userToday(userID))
	switch {
	case errors.Is(err, payments.ErrSeriesNotFound):
		return c.JSON(404, err.Error())
	case errors.Is(err, payments.ErrBillTracked), errors.Is(err, payments.ErrShopFollowed), errors.Is(err, payments.ErrNotABill):
		return c.JSON(409, err.Error())
	case err != nil:
		log.Println("Error loading bank bill:", err)
		return c.JSON(500, "internal server error")
	}
	return c.JSON(200, pick)
}

type addItemRuleRequest struct {
	SeriesID   *uuid.UUID `json:"seriesId"`
	MerchantID *uuid.UUID `json:"merchantId"`
	AccountID  *uuid.UUID `json:"accountId"`
}

// POST /items/:id/rules - wrapped in requireAuth. The item follows a bill
// or every charge from a shop from now on.
func (a *App) addItemRule(c *echo.Context) error {
	userID := userIDFromContext(c)
	itemID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(400, "invalid item id")
	}
	var req addItemRuleRequest
	if err := decodeStrict(c, &req); err != nil {
		return c.JSON(400, "invalid JSON body")
	}
	source := (&bankSourceRequest{SeriesID: req.SeriesID, MerchantID: req.MerchantID, AccountID: req.AccountID}).source()
	if source.SeriesID.Valid == source.MerchantID.Valid {
		return c.JSON(400, "give exactly one of seriesId or merchantId")
	}
	return a.mutateItem(c, userID, itemID, func(q items.Querier) error {
		return items.AddRule(q, userID, itemID, source.SeriesID, source.MerchantID, source.AccountID, a.userToday(userID))
	})
}

// DELETE /items/:id/rules/:ruleId - wrapped in requireAuth. Charges it
// already brought stay in the item's history.
func (a *App) removeItemRule(c *echo.Context) error {
	userID := userIDFromContext(c)
	itemID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(400, "invalid item id")
	}
	ruleID, err := uuid.Parse(c.Param("ruleId"))
	if err != nil {
		return c.JSON(400, "invalid rule id")
	}
	var seriesID uuid.NullUUID
	if err := a.mutateItem(c, userID, itemID, func(q items.Querier) error {
		seriesID, err = items.RemoveRule(q, userID, itemID, ruleID)
		return err
	}); err != nil {
		return err
	}
	if seriesID.Valid {
		if err := a.Payments.DetachSeriesFromItem(seriesID.UUID); err != nil {
			log.Println("Error reverting payment series after rule removal:", err)
		}
	}
	return nil
}

type assignChargesRequest struct {
	TransactionIDs []uuid.UUID `json:"transactionIds"`
}

// POST /items/:id/charges - wrapped in requireAuth. Puts specific charges
// on the item; a charge another item owns moves here.
func (a *App) assignItemCharges(c *echo.Context) error {
	userID := userIDFromContext(c)
	itemID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(400, "invalid item id")
	}
	var req assignChargesRequest
	if err := decodeStrict(c, &req); err != nil || len(req.TransactionIDs) == 0 {
		return c.JSON(400, "transactionIds is required")
	}
	return a.mutateItem(c, userID, itemID, func(q items.Querier) error {
		return items.AssignCharges(q, userID, itemID, req.TransactionIDs, a.userToday(userID))
	})
}

// mutateItem runs change in a transaction and responds with the updated
// item, like every other item mutation. A response already written (an
// error) is returned as-is.
func (a *App) mutateItem(c *echo.Context, userID, itemID uuid.UUID, change func(items.Querier) error) error {
	tx, err := a.DB.Begin()
	if err != nil {
		log.Println("Error starting transaction:", err)
		return c.JSON(500, "internal server error")
	}
	defer tx.Rollback()
	if err := change(tx); err != nil {
		return mapItemError(c, err)
	}
	if err := tx.Commit(); err != nil {
		log.Println("Error committing item change:", err)
		return c.JSON(500, "internal server error")
	}
	updated, err := items.LoadSingleItem(a.DB, a.userToday(userID), userID, itemID)
	if err != nil {
		return mapItemError(c, err)
	}
	return c.JSON(200, updated)
}

func decodeStrict(c *echo.Context, dst any) error {
	body := c.Request().Body
	defer body.Close()
	decoder := json.NewDecoder(body)
	decoder.DisallowUnknownFields()
	return decoder.Decode(dst)
}
