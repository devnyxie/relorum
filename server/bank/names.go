package bank

import (
	"log"
	"strings"
	"unicode/utf8"

	"github.com/devnyxie/relorum/auth"
	"github.com/google/uuid"
	"github.com/labstack/echo/v5"
)

type renameConnectionRequest struct {
	// Empty goes back to the bank's own name.
	Name *string `json:"name"`
}

// RenameBankConnection - PATCH /bank/connections/:id - wrapped in
// requireAuth. The user's own name for the bank ("Dad's Revolut"), shown
// wherever the bank is.
func (s *Service) RenameBankConnection(c *echo.Context) error {
	userID := auth.UserIDFromContext(c)
	connID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(404, "connection not found")
	}
	var req renameConnectionRequest
	if err := c.Bind(&req); err != nil || req.Name == nil {
		return c.JSON(400, "name is required")
	}
	var name *string
	if trimmed := strings.TrimSpace(*req.Name); trimmed != "" {
		if utf8.RuneCountInString(trimmed) > 40 {
			return c.JSON(400, "name must be at most 40 characters")
		}
		name = &trimmed
	}
	res, err := s.DB.Exec(`UPDATE bank_connections SET custom_name=$1 WHERE id=$2 AND user_id=$3`, name, connID, userID)
	if err != nil {
		log.Println("Error renaming bank connection:", err)
		return c.JSON(500, "internal server error")
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return c.JSON(404, "connection not found")
	}
	return c.JSON(200, map[string]any{"id": connID, "name": name})
}
