package wishes

import (
	"database/sql"
	"errors"

	"github.com/google/uuid"
	"github.com/labstack/echo/v5"
)

// The ranking: every wish has a position among its user's, most wanted
// first. A decided wish keeps its place, so undoing the decision restores it.

var errMove = errors.New("say which wish to put it before or after")

// lockOrder lets one change at a time touch the user's ranking. Taken
// before any wish's own lock.
func lockOrder(tx *sql.Tx, userID uuid.UUID) error {
	_, err := tx.Exec(`SELECT 1 FROM users WHERE id = $1 FOR NO KEY UPDATE`, userID)
	return err
}

// endPosition is a free place at the top or the bottom of the ranking.
func endPosition(tx *sql.Tx, userID uuid.UUID, top bool) (int, error) {
	query := `SELECT COALESCE(MAX(position), 0) + 1 FROM wishes WHERE user_id = $1`
	if top {
		query = `SELECT COALESCE(MIN(position), 2) - 1 FROM wishes WHERE user_id = $1`
	}
	var position int
	err := tx.QueryRow(query, userID).Scan(&position)
	return position, err
}

// MoveWish - PUT /users/me/wishes/:id/position - wrapped in requireAuth.
// Puts an open wish right before or right after another one. Relative to a
// neighbour, so it means the same from a filtered or slightly stale list.
func (s *Service) MoveWish(c *echo.Context) error {
	var req struct {
		Before *uuid.UUID `json:"before"`
		After  *uuid.UUID `json:"after"`
	}
	if err := c.Bind(&req); err != nil {
		return errorResponse(c, errBadRequest)
	}
	if (req.Before == nil) == (req.After == nil) {
		return errorResponse(c, errMove)
	}
	neighbour, side := req.Before, -1
	if req.After != nil {
		neighbour, side = req.After, 1
	}
	return s.inTx(c, func(tx *sql.Tx, userID, wishID uuid.UUID, st state) error {
		if st.outcome.Valid {
			return errDecided
		}
		var place int
		err := tx.QueryRow(`SELECT position FROM wishes WHERE id = $1 AND user_id = $2`, *neighbour, userID).Scan(&place)
		if errors.Is(err, sql.ErrNoRows) {
			return errNotFound
		}
		if err != nil {
			return err
		}
		_, err = tx.Exec(
			`UPDATE wishes w SET position = r.n
			 FROM (
			   SELECT id, row_number() OVER (
			     ORDER BY CASE WHEN id = $2 THEN $3::int ELSE position END, CASE WHEN id = $2 THEN $4::int ELSE 0 END
			   ) AS n
			   FROM wishes WHERE user_id = $1
			 ) r
			 WHERE r.id = w.id AND w.position <> r.n`,
			userID, wishID, place, side,
		)
		return err
	})
}
