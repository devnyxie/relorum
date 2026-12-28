package refunds

import (
	"errors"
	"log"

	"github.com/devnyxie/relorum/auth"
	"github.com/google/uuid"
	"github.com/labstack/echo/v5"
)

const maxQueryLength = 200

// Status is the HTTP status for one of this package's errors.
func Status(err error) (int, bool) {
	switch {
	case errors.Is(err, ErrNotFound):
		return 404, true
	case errors.Is(err, ErrDirection), errors.Is(err, ErrCurrency), errors.Is(err, ErrNothingLeft):
		return 400, true
	}
	return 0, false
}

func errorResponse(c *echo.Context, err error) error {
	if status, ok := Status(err); ok {
		return c.JSON(status, err.Error())
	}
	log.Println("Error handling refunds:", err)
	return c.JSON(500, "internal server error")
}

// GetRefunds - GET /transactions/:id/refunds - wrapped in requireAuth.
func (s *Service) GetRefunds(c *echo.Context) error {
	txID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return errorResponse(c, ErrNotFound)
	}
	out, err := s.Of(auth.UserIDFromContext(c), txID)
	if err != nil {
		return errorResponse(c, err)
	}
	return c.JSON(200, out)
}

// GetCandidates - GET /transactions/:id/refund-candidates?q= - wrapped in
// requireAuth.
func (s *Service) GetCandidates(c *echo.Context) error {
	txID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return errorResponse(c, ErrNotFound)
	}
	q := c.QueryParam("q")
	if len(q) > maxQueryLength {
		return c.JSON(400, "search text too long")
	}
	found, err := s.Candidates(auth.UserIDFromContext(c), txID, q)
	if err != nil {
		return errorResponse(c, err)
	}
	return c.JSON(200, found)
}

// PutRefund - PUT /transactions/:id/refunds/:other - wrapped in requireAuth.
func (s *Service) PutRefund(c *echo.Context) error {
	return s.change(c, s.Link)
}

// DeleteRefund - DELETE /transactions/:id/refunds/:other - wrapped in
// requireAuth. :other is the id of one of the links GetRefunds lists.
func (s *Service) DeleteRefund(c *echo.Context) error {
	return s.change(c, func(userID, a, b uuid.UUID) error {
		if err := s.RemoveUntracked(userID, a, b); !errors.Is(err, ErrNotFound) {
			return err
		}
		return s.Unlink(userID, a, b)
	})
}

func (s *Service) change(c *echo.Context, apply func(userID, a, b uuid.UUID) error) error {
	a, errA := uuid.Parse(c.Param("id"))
	b, errB := uuid.Parse(c.Param("other"))
	if errA != nil || errB != nil {
		return errorResponse(c, ErrNotFound)
	}
	if err := apply(auth.UserIDFromContext(c), a, b); err != nil {
		return errorResponse(c, err)
	}
	return c.NoContent(204)
}
