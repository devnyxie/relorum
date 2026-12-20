package labels

import (
	"database/sql"
	"errors"
	"log"
	"strings"

	"github.com/devnyxie/relorum/auth"
	"github.com/devnyxie/relorum/merchants"
	"github.com/google/uuid"
	"github.com/labstack/echo/v5"
)

const maxTitleLength = 120

type Service struct {
	DB *sql.DB
}

func NewService(db *sql.DB) *Service {
	return &Service{DB: db}
}

func respondError(c *echo.Context, err error) error {
	switch {
	case errors.Is(err, ErrRuleNotFound), errors.Is(err, ErrBatchNotFound):
		return c.JSON(404, "not found")
	}
	log.Println("Error in labels:", err)
	return c.JSON(500, "internal server error")
}

// GET /bank/label-rules
func (s *Service) GetRules(c *echo.Context) error {
	rules, err := Rules(s.DB, auth.UserIDFromContext(c))
	if err != nil {
		return respondError(c, err)
	}
	return c.JSON(200, rules)
}

type ruleRequest struct {
	Category *string `json:"category"`
	Title    *string `json:"title"`
}

// PUT /bank/label-rules/:id - both halves of the label; null for one the
// rule leaves alone.
func (s *Service) PutRule(c *echo.Context) error {
	id, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(404, "not found")
	}
	var req ruleRequest
	if err := c.Bind(&req); err != nil {
		return c.JSON(400, "invalid request body")
	}
	if req.Title != nil {
		trimmed := strings.TrimSpace(*req.Title)
		if len(trimmed) > maxTitleLength {
			return c.JSON(400, "title is too long")
		}
		req.Title = &trimmed
		if trimmed == "" {
			req.Title = nil
		}
	}
	if req.Category != nil && !merchants.AllowedEditCategories[*req.Category] {
		return c.JSON(400, "unsupported category")
	}
	if req.Category == nil && req.Title == nil {
		return c.JSON(400, "a rule needs a title or a category")
	}
	if err := UpdateRule(s.DB, auth.UserIDFromContext(c), id, Edit{Category: req.Category, Title: req.Title}); err != nil {
		return respondError(c, err)
	}
	return c.NoContent(204)
}

// DELETE /bank/label-rules/:id?keep=true - the payments it labelled go back
// to the categorizer's label, or with keep hold its label.
func (s *Service) DeleteRule(c *echo.Context) error {
	id, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(404, "not found")
	}
	if err := DeleteRule(s.DB, auth.UserIDFromContext(c), id, c.QueryParam("keep") == "true"); err != nil {
		return respondError(c, err)
	}
	return c.NoContent(204)
}

// POST /bank/label-batches/:id/undo
func (s *Service) UndoBatch(c *echo.Context) error {
	id, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(404, "not found")
	}
	if err := Undo(s.DB, auth.UserIDFromContext(c), id); err != nil {
		return respondError(c, err)
	}
	return c.NoContent(204)
}
