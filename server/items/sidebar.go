package items

import (
	"database/sql"
	"time"

	"github.com/google/uuid"
)

// MarkViewed stamps the item as just opened by its owner - the sidebar's
// "recent" list orders by this.
func MarkViewed(q Querier, userID, itemID uuid.UUID, at time.Time) error {
	return stampOwned(q, `UPDATE tracked_items SET last_viewed_at=$1 WHERE id=$2 AND user_id=$3`,
		userID, itemID, sql.NullTime{Time: at.UTC(), Valid: true})
}

// SetPinned pins the item to the sidebar (stamped, so pins list in the order
// made) or unpins it. Re-pinning keeps the original place.
func SetPinned(q Querier, userID, itemID uuid.UUID, pinned bool, at time.Time) error {
	if !pinned {
		return stampOwned(q, `UPDATE tracked_items SET pinned_at=$1 WHERE id=$2 AND user_id=$3`,
			userID, itemID, sql.NullTime{})
	}
	return stampOwned(q, `UPDATE tracked_items SET pinned_at=COALESCE(pinned_at, $1) WHERE id=$2 AND user_id=$3`,
		userID, itemID, sql.NullTime{Time: at.UTC(), Valid: true})
}

func stampOwned(q Querier, query string, userID, itemID uuid.UUID, at sql.NullTime) error {
	res, err := q.Exec(query, at, itemID, userID)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return ErrNotFound
	}
	return nil
}
