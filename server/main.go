package main

import (
	"context"
	"database/sql"
	"fmt"
	"log"
	"os"
	"os/signal"
	"syscall"

	_ "github.com/jackc/pgx/v5/stdlib"
	"github.com/joho/godotenv"
	"github.com/labstack/echo/v5"
	"github.com/labstack/echo/v5/middleware"
	"github.com/pressly/goose/v3"
)

type App struct {
	DB         *sql.DB
	WaitlistDB *sql.DB
}

func getDatabaseUrl() (string, error) {
	username := os.Getenv("POSTGRES_USER")
	password := os.Getenv("POSTGRES_PASSWORD")
	port := os.Getenv("POSTGRES_PORT")
	dbname := os.Getenv("POSTGRES_DB")
	host := os.Getenv("POSTGRES_HOST")
	if username == "" || password == "" || port == "" || dbname == "" || host == "" {
		return "", fmt.Errorf("Missing required environment variables for database connection")
	}
	str := fmt.Sprintf("postgres://%s:%s@%s:%s/%s?sslmode=disable", username, password, host, port, dbname)
	return str, nil
}

func (a *App) init() error {
	_ = godotenv.Load()

	dbURL, err := getDatabaseUrl()
	if err != nil {
		return err
	}

	db, err := sql.Open("pgx", dbURL)
	if err != nil {
		return err
	}
	fmt.Println("connected...")

	if err := goose.SetDialect("postgres"); err != nil {
		db.Close()
		return err
	}

	if err := goose.Up(db, "db/migrations"); err != nil {
		db.Close()
		return err
	}
	a.DB = db
	return nil
}

func main() {
	ctx, cancel := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer cancel()

	app := &App{}

	// Postgres/users is a separate, pre-existing concern from the waitlist
	// below — deliberately non-fatal here so the waitlist keeps working
	// (e.g. deployed standalone) even when Postgres isn't configured/reachable.
	if err := app.init(); err != nil {
		log.Printf("users/Postgres unavailable, continuing without it: %v", err)
	} else {
		defer app.DB.Close()
	}

	waitlistDB, err := openWaitlistDB()
	if err != nil {
		log.Fatal(err)
	}
	defer waitlistDB.Close()
	app.WaitlistDB = waitlistDB

	e := echo.New()

	// Global rather than per-route: Echo's built-in OPTIONS handler for
	// preflight requests runs outside a route's own middleware chain, so
	// CORS has to be registered with e.Use() to actually cover preflight.
	e.Use(middleware.CORS("*"))

	if app.DB != nil {
		e.GET("/users/:id", app.getUser)
		e.POST("/users", app.createUser)
	}
	e.POST("/waitlist", app.createWaitlistEntry)

	sc := echo.StartConfig{Address: ":8080"}

	if err := sc.Start(ctx, e); err != nil {
		e.Logger.Error(err.Error())
		os.Exit(1)
	}
}
