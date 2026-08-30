package main

import (
	"database/sql"
	"log"

	"github.com/google/uuid"
	"github.com/labstack/echo/v5"
)

// allowedCurrencies gates PATCH /users/me/currency against typos/garbage -
// deliberately just the currencies of countries this app's bank sync
// already supports (see ERSTE_COUNTRIES in settings-app.tsx) plus USD/GBP
// as common non-Erste-market defaults, not an exhaustive ISO 4217 list.
var allowedCurrencies = map[string]bool{
	"USD": true, "EUR": true, "GBP": true,
	"PLN": true, "CZK": true, "HUF": true, "RON": true,
}

// type CreateUserRequest struct {
//     Name  string `json:"name"`
//     Email string `json:"email"`
//     Age   int    `json:"age"`
// }

// func handler(w http.ResponseWriter, r *http.Request) {
//     var req CreateUserRequest

//     decoder := json.NewDecoder(r.Body)
//     decoder.DisallowUnknownFields() // optional: reject unexpected fields
//     if err := decoder.Decode(&req); err != nil {
//         http.Error(w, "invalid JSON body", http.StatusBadRequest)
//         return
//     }

//     fmt.Printf("%+v\n", req)
// }

type User struct {
	ID       uuid.UUID `json:"id"`
	Name     string    `json:"name"`
	Username string    `json:"username"`
	Email    string    `json:"email"`
	Currency string    `json:"currency"`
}

func (a *App) getUser(c *echo.Context) error {
	id := c.Param("id")
	var user User
	err := a.DB.QueryRow("SELECT id, name, username, email, currency FROM users WHERE id=$1", id).
		Scan(&user.ID, &user.Name, &user.Username, &user.Email, &user.Currency)
	if err == sql.ErrNoRows {
		return c.JSON(404, "user not found")
	}
	if err != nil {
		log.Println("Error querying user:", err)
		return c.JSON(500, "Internal Server Error")
	}
	return c.JSON(200, user)
}

type updateCurrencyRequest struct {
	Currency string `json:"currency"`
}

// PATCH /users/me/currency - wrapped in requireAuth (see main.go). Only
// touches the display currency used for tracked-item prices (see
// lib/jinsei.ts's formatPrice) - it's not a real conversion, bank
// transaction amounts stay in whatever currency the connected account
// actually reports (see server/bank.go).
func (a *App) updateCurrency(c *echo.Context) error {
	userID := userIDFromContext(c)
	var req updateCurrencyRequest
	if err := c.Bind(&req); err != nil {
		return c.JSON(400, "invalid request body")
	}
	if !allowedCurrencies[req.Currency] {
		return c.JSON(400, "unsupported currency")
	}
	if _, err := a.DB.Exec("UPDATE users SET currency=$1 WHERE id=$2", req.Currency, userID); err != nil {
		log.Println("Error updating user currency:", err)
		return c.JSON(500, "internal server error")
	}
	return c.JSON(200, map[string]string{"currency": req.Currency})
}
