// Package tags is the user's own labels for tracked items: optional, any
// number per item, each with a name and a colour from a fixed palette (see
// 00032_item_tags.sql). Item ownership of a tag is enforced by item_tags'
// composite foreign keys, so nothing here can attach one user's tag to
// another user's item even by mistake.
package tags

import (
	"database/sql"
	"errors"
	"log"
	"strings"

	"github.com/devnyxie/relorum/auth"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/labstack/echo/v5"
)

// Palette is every colour a tag can have, in the order new tags take them.
// Mirrors the CHECK constraint on tags.color and the frontend's palette.
var Palette = []string{
	"blue", "orange", "green", "pink", "purple", "teal", "yellow",
	"indigo", "red", "mint", "cyan", "brown", "gray",
}

const maxNameLength = 40

var (
	ErrNotFound      = errors.New("tag not found")
	ErrDuplicateName = errors.New("a tag with this name already exists")
	ErrInvalidName   = errors.New("tag name must be 1 to 40 characters")
	ErrInvalidColor  = errors.New("invalid tag colour")
)

type Tag struct {
	ID    uuid.UUID `json:"id"`
	Name  string    `json:"name"`
	Color string    `json:"color"`
}

type TagWithCount struct {
	Tag
	ItemCount int `json:"itemCount"`
}

// Querier is satisfied by *sql.DB and *sql.Tx, so callers can run these
// inside their own transaction.
type Querier interface {
	QueryRow(query string, args ...any) *sql.Row
	Query(query string, args ...any) (*sql.Rows, error)
	Exec(query string, args ...any) (sql.Result, error)
}

func validColor(color string) bool {
	for _, c := range Palette {
		if c == color {
			return true
		}
	}
	return false
}

func normalizeName(name string) (string, error) {
	name = strings.Join(strings.Fields(name), " ")
	if name == "" || len([]rune(name)) > maxNameLength {
		return "", ErrInvalidName
	}
	return name, nil
}

func isUniqueViolation(err error) bool {
	var pgErr *pgconn.PgError
	return errors.As(err, &pgErr) && pgErr.Code == "23505"
}

// nextColor gives a new tag the first palette colour the user isn't using
// yet, so a fresh set of tags comes out distinct without anyone choosing.
func nextColor(q Querier, userID uuid.UUID) (string, error) {
	rows, err := q.Query(`SELECT DISTINCT color FROM tags WHERE user_id=$1`, userID)
	if err != nil {
		return "", err
	}
	defer rows.Close()
	used := map[string]bool{}
	for rows.Next() {
		var c string
		if err := rows.Scan(&c); err != nil {
			return "", err
		}
		used[c] = true
	}
	for _, c := range Palette {
		if !used[c] {
			return c, nil
		}
	}
	return Palette[len(used)%len(Palette)], nil
}

// Create makes a tag. An empty color picks the next unused palette colour.
func Create(q Querier, userID uuid.UUID, name, color string) (Tag, error) {
	name, err := normalizeName(name)
	if err != nil {
		return Tag{}, err
	}
	if color == "" {
		if color, err = nextColor(q, userID); err != nil {
			return Tag{}, err
		}
	} else if !validColor(color) {
		return Tag{}, ErrInvalidColor
	}
	tag := Tag{ID: uuid.New(), Name: name, Color: color}
	_, err = q.Exec(`INSERT INTO tags (id, user_id, name, color) VALUES ($1,$2,$3,$4)`, tag.ID, userID, tag.Name, tag.Color)
	if isUniqueViolation(err) {
		return Tag{}, ErrDuplicateName
	}
	return tag, err
}

// FindOrCreate returns the user's tag with this name (any case), creating it
// if there isn't one.
func FindOrCreate(q Querier, userID uuid.UUID, name string) (Tag, error) {
	clean, err := normalizeName(name)
	if err != nil {
		return Tag{}, err
	}
	var tag Tag
	err = q.QueryRow(
		`SELECT id, name, color FROM tags WHERE user_id=$1 AND lower(name)=lower($2)`, userID, clean,
	).Scan(&tag.ID, &tag.Name, &tag.Color)
	if err == sql.ErrNoRows {
		return Create(q, userID, clean, "")
	}
	return tag, err
}

func List(q Querier, userID uuid.UUID) ([]TagWithCount, error) {
	rows, err := q.Query(
		`SELECT t.id, t.name, t.color, count(it.item_id)
		 FROM tags t LEFT JOIN item_tags it ON it.tag_id = t.id
		 WHERE t.user_id=$1
		 GROUP BY t.id
		 ORDER BY lower(t.name)`,
		userID,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []TagWithCount{}
	for rows.Next() {
		var t TagWithCount
		if err := rows.Scan(&t.ID, &t.Name, &t.Color, &t.ItemCount); err != nil {
			return nil, err
		}
		out = append(out, t)
	}
	return out, rows.Err()
}

// Update renames and/or recolours a tag; nil leaves that field as it is.
func Update(q Querier, userID, tagID uuid.UUID, name, color *string) (Tag, error) {
	var tag Tag
	err := q.QueryRow(`SELECT id, name, color FROM tags WHERE id=$1 AND user_id=$2`, tagID, userID).Scan(&tag.ID, &tag.Name, &tag.Color)
	if err == sql.ErrNoRows {
		return Tag{}, ErrNotFound
	}
	if err != nil {
		return Tag{}, err
	}
	if name != nil {
		if tag.Name, err = normalizeName(*name); err != nil {
			return Tag{}, err
		}
	}
	if color != nil {
		if !validColor(*color) {
			return Tag{}, ErrInvalidColor
		}
		tag.Color = *color
	}
	_, err = q.Exec(`UPDATE tags SET name=$1, color=$2 WHERE id=$3 AND user_id=$4`, tag.Name, tag.Color, tagID, userID)
	if isUniqueViolation(err) {
		return Tag{}, ErrDuplicateName
	}
	return tag, err
}

func Delete(q Querier, userID, tagID uuid.UUID) error {
	res, err := q.Exec(`DELETE FROM tags WHERE id=$1 AND user_id=$2`, tagID, userID)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return ErrNotFound
	}
	return nil
}

// SetForItem replaces an item's tags with exactly tagIDs. A tag id that isn't
// the user's fails the composite foreign key and comes back as ErrNotFound.
func SetForItem(q Querier, userID, itemID uuid.UUID, tagIDs []uuid.UUID) error {
	if _, err := q.Exec(`DELETE FROM item_tags WHERE item_id=$1 AND user_id=$2`, itemID, userID); err != nil {
		return err
	}
	for _, tagID := range tagIDs {
		_, err := q.Exec(
			`INSERT INTO item_tags (item_id, tag_id, user_id) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING`,
			itemID, tagID, userID,
		)
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23503" {
			return ErrNotFound
		}
		if err != nil {
			return err
		}
	}
	return nil
}

// ForItems loads the tags of the given items, keyed by item id, each list
// sorted by name. Items without tags are absent from the map.
func ForItems(q Querier, itemIDs []uuid.UUID) (map[uuid.UUID][]Tag, error) {
	out := map[uuid.UUID][]Tag{}
	if len(itemIDs) == 0 {
		return out, nil
	}
	ids := make([]string, len(itemIDs))
	for i, id := range itemIDs {
		ids[i] = id.String()
	}
	rows, err := q.Query(
		`SELECT it.item_id, t.id, t.name, t.color
		 FROM item_tags it JOIN tags t ON t.id = it.tag_id
		 WHERE it.item_id = ANY($1::uuid[])
		 ORDER BY lower(t.name)`,
		"{"+strings.Join(ids, ",")+"}",
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var itemID uuid.UUID
		var t Tag
		if err := rows.Scan(&itemID, &t.ID, &t.Name, &t.Color); err != nil {
			return nil, err
		}
		out[itemID] = append(out[itemID], t)
	}
	return out, rows.Err()
}

type Service struct {
	DB *sql.DB
}

func NewService(db *sql.DB) *Service {
	return &Service{DB: db}
}

// RespondError maps tag errors to HTTP statuses, for the tag endpoints here
// and the item endpoint that sets an item's tags.
func RespondError(c *echo.Context, err error) error {
	switch {
	case errors.Is(err, ErrNotFound):
		return c.JSON(404, err.Error())
	case errors.Is(err, ErrDuplicateName):
		return c.JSON(409, err.Error())
	case errors.Is(err, ErrInvalidName), errors.Is(err, ErrInvalidColor):
		return c.JSON(400, err.Error())
	}
	log.Println("Error in tags:", err)
	return c.JSON(500, "internal server error")
}

// GET /tags
func (s *Service) GetTags(c *echo.Context) error {
	list, err := List(s.DB, auth.UserIDFromContext(c))
	if err != nil {
		return RespondError(c, err)
	}
	return c.JSON(200, list)
}

type tagRequest struct {
	Name  *string `json:"name"`
	Color *string `json:"color"`
}

// POST /tags
func (s *Service) CreateTag(c *echo.Context) error {
	var req tagRequest
	if err := c.Bind(&req); err != nil || req.Name == nil {
		return c.JSON(400, "name is required")
	}
	color := ""
	if req.Color != nil {
		color = *req.Color
	}
	tag, err := Create(s.DB, auth.UserIDFromContext(c), *req.Name, color)
	if err != nil {
		return RespondError(c, err)
	}
	return c.JSON(200, tag)
}

// PATCH /tags/:id
func (s *Service) UpdateTag(c *echo.Context) error {
	tagID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(400, "invalid tag id")
	}
	var req tagRequest
	if err := c.Bind(&req); err != nil {
		return c.JSON(400, "invalid JSON body")
	}
	tag, err := Update(s.DB, auth.UserIDFromContext(c), tagID, req.Name, req.Color)
	if err != nil {
		return RespondError(c, err)
	}
	return c.JSON(200, tag)
}

// DELETE /tags/:id - removes it from every item it was on.
func (s *Service) DeleteTag(c *echo.Context) error {
	tagID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(400, "invalid tag id")
	}
	if err := Delete(s.DB, auth.UserIDFromContext(c), tagID); err != nil {
		return RespondError(c, err)
	}
	return c.JSON(200, map[string]string{"status": "deleted"})
}
