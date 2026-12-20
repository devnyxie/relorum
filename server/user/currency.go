package user

import (
	"database/sql"
	"log"

	"github.com/devnyxie/relorum/auth"
	"github.com/devnyxie/relorum/fx"
	"github.com/google/uuid"
	"github.com/labstack/echo/v5"
)

// A user's primary currency is the one totals add up in: every amount
// keeps its own currency (accounts, items, wishes, the cushion) and converts
// to it at reference rates (see server/fx) only where amounts are added
// together, so a switch relabels nothing. The first bank connected
// suggests it.

type Currency struct {
	Code string `json:"code"`
	Name string `json:"name"`
}

// ListCurrencies - GET /currencies - public. The currencies people can pick for amounts and totals: the
// selectable rows of the currencies table, each one fully covered by
// exchange rates (see server/fx).
func (s *Service) ListCurrencies(c *echo.Context) error {
	rows, err := s.DB.Query(`SELECT code, name FROM currencies WHERE selectable ORDER BY name`)
	if err != nil {
		log.Println("Error listing currencies:", err)
		return c.JSON(500, "internal server error")
	}
	defer rows.Close()
	out := []Currency{}
	for rows.Next() {
		var cur Currency
		if err := rows.Scan(&cur.Code, &cur.Name); err != nil {
			log.Println("Error scanning currency:", err)
			return c.JSON(500, "internal server error")
		}
		out = append(out, cur)
	}
	return c.JSON(200, out)
}

// AdoptFirstBankCurrency makes the bank's currency the primary currency
// when connID brought the user's first accounts and they share one
// selectable currency. A renewal or a later bank leaves the choice alone.
func AdoptFirstBankCurrency(db *sql.DB, userID, connID uuid.UUID) error {
	var code string
	err := db.QueryRow(
		`SELECT MIN(ba.currency)
		 FROM bank_connections bc
		 JOIN accounts ba ON ba.connection_id = bc.id
		 LEFT JOIN currencies c ON c.code = ba.currency
		 WHERE bc.id = $1 AND bc.user_id = $2
		   AND NOT EXISTS (SELECT 1 FROM accounts o WHERE o.user_id = $2
		                     AND (o.connection_id IS DISTINCT FROM bc.id OR o.created_at < bc.created_at))
		 HAVING COUNT(DISTINCT ba.currency) = 1 AND bool_and(c.selectable)`,
		connID, userID,
	).Scan(&code)
	if err == sql.ErrNoRows {
		return nil
	}
	if err != nil {
		return err
	}
	return setCurrency(db, userID, code)
}

// setCurrency switches the primary currency. Every stored amount keeps its
// own, so nothing converts.
func setCurrency(db *sql.DB, userID uuid.UUID, currency string) error {
	_, err := db.Exec(`UPDATE users SET primary_currency=$1 WHERE id=$2`, currency, userID)
	return err
}

type updatePrimaryCurrencyRequest struct {
	Currency string `json:"primary_currency"`
}

// UpdatePrimaryCurrency - PATCH /users/me/primary-currency - wrapped in
// requireAuth.
func (s *Service) UpdatePrimaryCurrency(c *echo.Context) error {
	userID := auth.UserIDFromContext(c)
	var req updatePrimaryCurrencyRequest
	if err := c.Bind(&req); err != nil {
		return c.JSON(400, "invalid request body")
	}
	if ok, err := fx.Selectable(s.DB, req.Currency); err != nil {
		log.Println("Error checking currency:", err)
		return c.JSON(500, "internal server error")
	} else if !ok {
		return c.JSON(400, "unsupported currency")
	}
	if err := setCurrency(s.DB, userID, req.Currency); err != nil {
		log.Println("Error updating user currency:", err)
		return c.JSON(500, "internal server error")
	}
	return c.JSON(200, map[string]string{"primary_currency": req.Currency})
}
