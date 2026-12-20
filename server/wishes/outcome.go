package wishes

import (
	"database/sql"
	"errors"
	"log"
	"math"
	"time"

	"github.com/devnyxie/relorum/auth"
	"github.com/devnyxie/relorum/items"
	"github.com/devnyxie/relorum/user"
	"github.com/google/uuid"
	"github.com/labstack/echo/v5"
)

var (
	errDecided    = errors.New("this wish is already decided")
	errOpen       = errors.New("this wish isn't decided yet")
	errPurchase   = errors.New("purchase not found")
	errNotBought  = errors.New("only a bought wish can be tracked")
	errTracked    = errors.New("this wish is already tracked as an item")
	errKind       = errors.New("kind must be bought or dropped")
	errLifespan   = errors.New("lifespan must be between a month and 30 years")
	errBadRequest = errors.New("invalid request body")
	errUndoLate   = errors.New("too late to undo: put it back on the wishlist instead")
	errNotSaving  = errors.New("only an open wish can stop saving")
)

// undoWindow is how long after a decision Undo restores the wish as it was,
// money included: long enough for the toast, short enough that what was
// set aside is surely still there.
const undoWindow = 10 * time.Minute

// state is what the decision endpoints need to know about a wish.
type state struct {
	name         string
	iconKey      sql.NullString
	customIconID uuid.NullUUID
	outcome      sql.NullString
	transaction  uuid.NullUUID
	itemID       uuid.NullUUID
	decidedOn    sql.NullTime
	price        sql.NullFloat64
	currency     string
}

// lockState reads the wish inside tx, locking its row so two decisions
// can't race.
func lockState(tx *sql.Tx, userID, wishID uuid.UUID) (state, error) {
	var st state
	err := tx.QueryRow(
		`SELECT w.name, w.icon_key, w.custom_icon_id, o.kind, o.transaction_id, o.item_id, o.decided_on, p.amount, w.currency
		 FROM wishes w
		 LEFT JOIN wish_outcomes o ON o.wish_id = w.id
		 LEFT JOIN wish_price_now p ON p.wish_id = w.id
		 WHERE w.id = $1 AND w.user_id = $2
		 FOR UPDATE OF w`,
		wishID, userID,
	).Scan(&st.name, &st.iconKey, &st.customIconID, &st.outcome, &st.transaction, &st.itemID, &st.decidedOn, &st.price, &st.currency)
	if errors.Is(err, sql.ErrNoRows) {
		return st, errNotFound
	}
	return st, err
}

func errorResponse(c *echo.Context, err error) error {
	switch {
	case errors.Is(err, errNotFound), errors.Is(err, errPurchase):
		return c.JSON(404, err.Error())
	case errors.Is(err, errDecided), errors.Is(err, errOpen), errors.Is(err, errTracked),
		errors.Is(err, errUndoLate), errors.Is(err, errNotSaving):
		return c.JSON(409, err.Error())
	case errors.Is(err, errNotBought), errors.Is(err, errKind),
		errors.Is(err, errLifespan), errors.Is(err, errBadRequest):
		return c.JSON(400, err.Error())
	default:
		log.Println("Error deciding wish:", err)
		return c.JSON(500, "internal server error")
	}
}

// inTx runs change on the wish inside one transaction, then answers with
// the wish as it is after.
func (s *Service) inTx(c *echo.Context, change func(tx *sql.Tx, userID, wishID uuid.UUID, st state) error) error {
	userID := auth.UserIDFromContext(c)
	wishID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(400, "invalid wish id")
	}
	tx, err := s.DB.BeginTx(c.Request().Context(), nil)
	if err != nil {
		return errorResponse(c, err)
	}
	defer tx.Rollback()
	st, err := lockState(tx, userID, wishID)
	if err == nil {
		err = change(tx, userID, wishID, st)
	}
	if err == nil {
		err = tx.Commit()
	}
	if err != nil {
		return errorResponse(c, err)
	}
	return s.respond(c, userID, wishID)
}

type decideRequest struct {
	Kind          string     `json:"kind"`
	TransactionID *uuid.UUID `json:"transactionId"`
}

// Decide - POST /users/me/wishes/:id/outcome - wrapped in requireAuth.
// Bought (optionally with the purchase, which dates it) or let go. Either
// way what was set aside for it stops counting: spent on it, or free again
// (the account_set_aside view).
func (s *Service) Decide(c *echo.Context) error {
	var req decideRequest
	if err := c.Bind(&req); err != nil {
		return errorResponse(c, errBadRequest)
	}
	return s.inTx(c, func(tx *sql.Tx, userID, wishID uuid.UUID, st state) error {
		if st.outcome.Valid {
			return errDecided
		}
		if req.Kind != "bought" && req.Kind != "dropped" {
			return errKind
		}
		decidedOn := user.Today(s.DB, userID)
		var transactionID any
		if req.Kind == "bought" && req.TransactionID != nil {
			var date time.Time
			err := tx.QueryRow(
				`SELECT t.booking_date FROM transactions t
				 JOIN accounts a ON a.id = t.account_id
				 WHERE t.id = $1 AND a.user_id = $2 AND t.credit_debit = 'DBIT' AND t.booking_date IS NOT NULL`,
				*req.TransactionID, userID,
			).Scan(&date)
			if errors.Is(err, sql.ErrNoRows) {
				return errPurchase
			}
			if err != nil {
				return err
			}
			transactionID, decidedOn = *req.TransactionID, date
		}
		_, err := tx.Exec(
			`INSERT INTO wish_outcomes (wish_id, user_id, kind, decided_on, transaction_id) VALUES ($1,$2,$3,$4,$5)`,
			wishID, userID, req.Kind, decidedOn, transactionID,
		)
		return err
	})
}

// Reopen - DELETE /users/me/wishes/:id/outcome - wrapped in requireAuth.
// Puts a decided wish back on the wishlist as wanted: what was set aside
// for it was spent or freed when it was decided, so it isn't held again,
// and auto-save stays off. An item tracked since stays - it's its own
// thing now.
func (s *Service) Reopen(c *echo.Context) error {
	return s.inTx(c, func(tx *sql.Tx, userID, wishID uuid.UUID, st state) error {
		if !st.outcome.Valid {
			return errOpen
		}
		if _, err := tx.Exec(`DELETE FROM wish_outcomes WHERE wish_id=$1`, wishID); err != nil {
			return err
		}
		return release(tx, wishID)
	})
}

// UndoDecision - POST /users/me/wishes/:id/outcome/undo - wrapped in
// requireAuth. Right after a decision, takes it back as if it never
// happened: the money counts as set aside again and auto-save carries on.
func (s *Service) UndoDecision(c *echo.Context) error {
	return s.inTx(c, func(tx *sql.Tx, userID, wishID uuid.UUID, st state) error {
		if !st.outcome.Valid {
			return errOpen
		}
		if st.itemID.Valid {
			return errTracked
		}
		res, err := tx.Exec(`DELETE FROM wish_outcomes WHERE wish_id=$1 AND recorded_at > now() - $2 * interval '1 second'`,
			wishID, int(undoWindow.Seconds()))
		if err != nil {
			return err
		}
		if n, _ := res.RowsAffected(); n == 0 {
			return errUndoLate
		}
		return nil
	})
}

// StopSaving - DELETE /users/me/wishes/:id/saving - wrapped in requireAuth.
// Back to wanted: what it holds is freed and auto-save is paused.
func (s *Service) StopSaving(c *echo.Context) error {
	return s.inTx(c, func(tx *sql.Tx, userID, wishID uuid.UUID, st state) error {
		if st.outcome.Valid {
			return errNotSaving
		}
		return release(tx, wishID)
	})
}

// release frees everything wishID holds, one adjustment per account so the
// ledger keeps what was set aside and when it was let go, and pauses its
// auto-save (keeping the row, which remembers the month it last saved).
func release(tx *sql.Tx, wishID uuid.UUID) error {
	if _, err := tx.Exec(
		`INSERT INTO wish_contributions (wish_id, account_id, amount, source)
		 SELECT wish_id, account_id, -SUM(amount), 'adjustment' FROM wish_contributions
		 WHERE wish_id = $1 GROUP BY wish_id, account_id HAVING SUM(amount) <> 0`,
		wishID,
	); err != nil {
		return err
	}
	_, err := tx.Exec(`UPDATE wish_schedules SET active = false WHERE wish_id = $1`, wishID)
	return err
}

type trackRequest struct {
	// LifespanDays is how long the thing usually lasts before it's replaced.
	LifespanDays int `json:"lifespanDays"`
}

// lifespanRange is the durable item's min/max replacement window around
// the lifespan the user gave: a guess either way, which the item's own
// history refines.
func lifespanRange(days int) (int, int) {
	return int(math.Round(float64(days) * 0.85)), int(math.Round(float64(days) * 1.15))
}

// Track - POST /users/me/wishes/:id/item - wrapped in requireAuth. A bought
// wish becomes a durable item, starting from its purchase (or its price
// and the day it was bought, without one), with the wish's icon.
func (s *Service) Track(c *echo.Context) error {
	var req trackRequest
	if err := c.Bind(&req); err != nil {
		return errorResponse(c, errBadRequest)
	}
	return s.inTx(c, func(tx *sql.Tx, userID, wishID uuid.UUID, st state) error {
		switch {
		case st.outcome.String != "bought":
			return errNotBought
		case st.itemID.Valid:
			return errTracked
		case req.LifespanDays < 30 || req.LifespanDays > 30*365:
			return errLifespan
		}
		minDays, maxDays := lifespanRange(req.LifespanDays)
		var itemID uuid.UUID
		var err error
		if st.transaction.Valid {
			source := items.BankSource{TransactionIDs: []uuid.UUID{st.transaction.UUID}}
			itemID, err = items.CreateFromBank(tx, userID, "durable", st.name, sql.NullString{}, 0, minDays, maxDays, "auto", source, user.Today(s.DB, userID))
		} else {
			var price *float64
			if st.price.Valid {
				price = &st.price.Float64
			}
			itemID, err = items.StockCreate(tx, userID, "durable", st.name, st.currency, sql.NullString{}, price, minDays, maxDays, st.decidedOn.Time, "auto")
		}
		if err != nil {
			return err
		}
		if st.iconKey.Valid || st.customIconID.Valid {
			if err := items.SetIcon(tx, userID, itemID, st.iconKey, st.customIconID); err != nil {
				return err
			}
		}
		_, err = tx.Exec(`UPDATE wish_outcomes SET item_id=$1 WHERE wish_id=$2`, itemID, wishID)
		return err
	})
}
