package wishes

import (
	"database/sql"
	"errors"
	"log"
	"strings"
	"time"

	"github.com/devnyxie/relorum/auth"
	"github.com/devnyxie/relorum/user"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/labstack/echo/v5"
)

var (
	errDecided    = errors.New("this wish is already decided")
	errOpen       = errors.New("this wish isn't decided yet")
	errPurchase   = errors.New("purchase not found")
	errKind       = errors.New("kind must be bought or dropped")
	errBadRequest = errors.New("invalid request body")
	errUndoLate   = errors.New("too late to undo: put it back on the wishlist instead")
	errNotBought  = errors.New("only a bought wish has a purchase")
	errLinked     = errors.New("that payment is already linked to another wish")
	errNotSaving  = errors.New("only an open wish can stop saving")
)

// undoWindow is how long after a decision Undo restores the wish as it was,
// money included: long enough for the toast, short enough that what was
// set aside is surely still there.
const undoWindow = 10 * time.Minute

// state is what the decision endpoints need to know about a wish.
type state struct {
	outcome sql.NullString
}

// lockState reads the wish inside tx, locking the ranking and its row so
// two decisions can't race.
func lockState(tx *sql.Tx, userID, wishID uuid.UUID) (state, error) {
	var st state
	if err := lockOrder(tx, userID); err != nil {
		return st, err
	}
	err := tx.QueryRow(
		`SELECT o.kind
		 FROM wishes w
		 LEFT JOIN wish_outcomes o ON o.wish_id = w.id
		 WHERE w.id = $1 AND w.user_id = $2
		 FOR UPDATE OF w`,
		wishID, userID,
	).Scan(&st.outcome)
	if errors.Is(err, sql.ErrNoRows) {
		return st, errNotFound
	}
	return st, err
}

func errorResponse(c *echo.Context, err error) error {
	switch {
	case errors.Is(err, errNotFound), errors.Is(err, errPurchase):
		return c.JSON(404, err.Error())
	case errors.Is(err, errDecided), errors.Is(err, errOpen),
		errors.Is(err, errUndoLate), errors.Is(err, errNotSaving),
		errors.Is(err, errNotBought), errors.Is(err, errLinked):
		return c.JSON(409, err.Error())
	case errors.Is(err, errKind), errors.Is(err, errBadRequest), errors.Is(err, errMove):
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
		var transactionID *uuid.UUID
		if req.Kind == "bought" && req.TransactionID != nil {
			date, err := paymentDate(tx, userID, *req.TransactionID)
			if err != nil {
				return err
			}
			transactionID, decidedOn = req.TransactionID, date
		}
		_, err := tx.Exec(
			`INSERT INTO wish_outcomes (wish_id, user_id, kind, decided_on, transaction_id) VALUES ($1,$2,$3,$4,$5)`,
			wishID, userID, req.Kind, decidedOn, transactionID,
		)
		return linkError(err)
	})
}

// paymentDate is the day of one of the user's own outgoing payments.
func paymentDate(tx *sql.Tx, userID, transactionID uuid.UUID) (time.Time, error) {
	var date time.Time
	err := tx.QueryRow(
		`SELECT t.booking_date FROM transactions t
		 JOIN accounts a ON a.id = t.account_id
		 WHERE t.id = $1 AND a.user_id = $2 AND t.credit_debit = 'DBIT' AND t.booking_date IS NOT NULL`,
		transactionID, userID,
	).Scan(&date)
	if errors.Is(err, sql.ErrNoRows) {
		return date, errPurchase
	}
	return date, err
}

// linkError names the one constraint a link can break: a payment buys at
// most one wish.
func linkError(err error) error {
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) && pgErr.Code == "23505" && strings.Contains(pgErr.ConstraintName, "transaction_id") {
		return errLinked
	}
	return err
}

// SetPurchase - PUT /users/me/wishes/:id/outcome/purchase - wrapped in
// requireAuth. Links a bought wish to the payment it was bought with, or
// unlinks it (null), keeping the day it was bought.
func (s *Service) SetPurchase(c *echo.Context) error {
	var req struct {
		TransactionID *uuid.UUID `json:"transactionId"`
	}
	if err := c.Bind(&req); err != nil {
		return errorResponse(c, errBadRequest)
	}
	return s.inTx(c, func(tx *sql.Tx, userID, wishID uuid.UUID, st state) error {
		if st.outcome.String != "bought" {
			return errNotBought
		}
		if req.TransactionID == nil {
			_, err := tx.Exec(
				`UPDATE wish_outcomes o SET transaction_id = NULL,
				   decided_on = COALESCE((SELECT t.booking_date FROM transactions t WHERE t.id = o.transaction_id), o.decided_on)
				 WHERE o.wish_id = $1`, wishID)
			return err
		}
		date, err := paymentDate(tx, userID, *req.TransactionID)
		if err != nil {
			return err
		}
		_, err = tx.Exec(`UPDATE wish_outcomes SET transaction_id = $2, decided_on = $3 WHERE wish_id = $1`,
			wishID, *req.TransactionID, date)
		return linkError(err)
	})
}

// Reopen - DELETE /users/me/wishes/:id/outcome - wrapped in requireAuth.
// Puts a decided wish back on the wishlist as wanted: what was set aside
// for it was spent or freed when it was decided, so it isn't held again,
// and auto-save stays off. It joins at the bottom of the ranking.
func (s *Service) Reopen(c *echo.Context) error {
	return s.inTx(c, func(tx *sql.Tx, userID, wishID uuid.UUID, st state) error {
		if !st.outcome.Valid {
			return errOpen
		}
		if _, err := tx.Exec(`DELETE FROM wish_outcomes WHERE wish_id=$1`, wishID); err != nil {
			return err
		}
		position, err := endPosition(tx, userID, false)
		if err != nil {
			return err
		}
		if _, err := tx.Exec(`UPDATE wishes SET position = $2 WHERE id = $1`, wishID, position); err != nil {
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
