package income

import (
	"database/sql"
	"errors"
	"log"
	"time"

	"github.com/devnyxie/relorum/auth"
	"github.com/devnyxie/relorum/user"
	"github.com/google/uuid"
	"github.com/labstack/echo/v5"
)

type Service struct {
	DB *sql.DB
}

func NewService(db *sql.DB) *Service {
	return &Service{DB: db}
}

func respondError(c *echo.Context, err error) error {
	switch {
	case errors.Is(err, ErrNotFound):
		return c.JSON(404, err.Error())
	case errors.Is(err, ErrInvalidName), errors.Is(err, ErrInvalidSchedule), errors.Is(err, ErrInvalidSeries):
		return c.JSON(400, err.Error())
	}
	log.Println("Error in income:", err)
	return c.JSON(500, "internal server error")
}

// GET /users/me/income-sources
func (s *Service) GetIncomeSources(c *echo.Context) error {
	list, err := ListWithPayments(s.DB, auth.UserIDFromContext(c))
	if err != nil {
		return respondError(c, err)
	}
	return c.JSON(200, list)
}

// GET /users/me/income-sources/suggestions
func (s *Service) GetIncomeSuggestions(c *echo.Context) error {
	userID := auth.UserIDFromContext(c)
	list, err := Suggestions(s.DB, userID, time.Now().In(user.Location(s.DB, userID)))
	if err != nil {
		return respondError(c, err)
	}
	return c.JSON(200, list)
}

// GET /users/me/income-sources/payments: what an income can come from.
func (s *Service) GetPaymentChoices(c *echo.Context) error {
	userID := auth.UserIDFromContext(c)
	list, err := PaymentChoices(s.DB, userID, time.Now().In(user.Location(s.DB, userID)))
	if err != nil {
		return respondError(c, err)
	}
	return c.JSON(200, list)
}

type dismissRequest struct {
	SeriesIDs []uuid.UUID `json:"series_ids"`
}

// POST /users/me/income-sources/suggestions/dismissals: "Not this one".
func (s *Service) DismissSuggestion(c *echo.Context) error {
	var req dismissRequest
	if err := c.Bind(&req); err != nil || len(req.SeriesIDs) == 0 {
		return c.JSON(400, "series_ids is required")
	}
	if err := Dismiss(s.DB, auth.UserIDFromContext(c), req.SeriesIDs); err != nil {
		return respondError(c, err)
	}
	return c.NoContent(204)
}

// POST /users/me/income-sources
func (s *Service) CreateIncomeSource(c *echo.Context) error {
	var src Source
	if err := c.Bind(&src); err != nil {
		return c.JSON(400, "invalid request")
	}
	src.ID = uuid.Nil
	saved, err := Save(s.DB, auth.UserIDFromContext(c), src)
	if err != nil {
		return respondError(c, err)
	}
	return c.JSON(201, saved)
}

// PUT /users/me/income-sources/:id replaces the source, links included.
func (s *Service) UpdateIncomeSource(c *echo.Context) error {
	id, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(404, ErrNotFound.Error())
	}
	var src Source
	if err := c.Bind(&src); err != nil {
		return c.JSON(400, "invalid request")
	}
	src.ID = id
	saved, err := Save(s.DB, auth.UserIDFromContext(c), src)
	if err != nil {
		return respondError(c, err)
	}
	return c.JSON(200, saved)
}

// DELETE /users/me/income-sources/:id
func (s *Service) DeleteIncomeSource(c *echo.Context) error {
	id, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(404, ErrNotFound.Error())
	}
	if err := Delete(s.DB, auth.UserIDFromContext(c), id); err != nil {
		return respondError(c, err)
	}
	return c.NoContent(204)
}
