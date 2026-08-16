package main

import (
	"database/sql"
	"encoding/json"
	"log"

	"github.com/google/uuid"
	"github.com/labstack/echo/v5"
)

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
}

func (a *App) getUser(c *echo.Context) error {
	id := c.Param("id")
	var user User
	err := a.DB.QueryRow("SELECT id, name, username, email FROM users WHERE id=$1", id).
		Scan(&user.ID, &user.Name, &user.Username, &user.Email)
	if err == sql.ErrNoRows {
		return c.JSON(404, "user not found")
	}
	if err != nil {
		log.Println("Error querying user:", err)
		return c.JSON(500, "Internal Server Error")
	}
	return c.JSON(200, user)
}

type CreateUserRequest struct {
	ID       uuid.UUID `json:"id"`
	Name     string    `json:"name"`
	Username string    `json:"username"`
	Email    string    `json:"email"`
}

func (a *App) createUser(c *echo.Context) error {
	var userReq CreateUserRequest
	body := c.Request().Body
	defer body.Close()
	decoder := json.NewDecoder(body)
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&userReq); err != nil {
		return c.JSON(400, "invalid JSON body")
	}
	if userReq.Name == "" || userReq.Username == "" || userReq.Email == "" {
		return c.JSON(400, "missing required fields")
	}
	id, err := uuid.NewRandom()
	if err != nil {
		return c.JSON(500, "failed to generate UUID")
	}
	userReq.ID = id
	_, err = a.DB.Query("INSERT INTO users (id, name, username, email) VALUES ($1, $2, $3, $4);", userReq.ID, userReq.Name, userReq.Username, userReq.Email)
	if err != nil {
		log.Println("Error creating user:", err)
		return c.JSON(500, err.Error())
	}
	return c.JSON(200, userReq)
}
