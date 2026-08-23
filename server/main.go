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

	// PostgreSQL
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
	// SQLite
	waitlistDB, err := openWaitlistDB()
	if err != nil {
		return err
	}
	a.WaitlistDB = waitlistDB

	return nil
}

func main() {
	ctx, cancel := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer cancel()

	app := &App{}

	err := app.init()

	if err != nil {
		log.Printf("Failed to initialize app: %v", err)
		os.Exit(1)

	}

	defer app.DB.Close()

	defer app.WaitlistDB.Close()

	e := echo.New()

	e.Use(middleware.CORS("*"))

	e.GET("/users/:id", app.getUser)
	e.POST("/users", app.createUser)
	e.POST("/waitlist", app.createWaitlistEntry)

	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}
	sc := echo.StartConfig{Address: ":" + port}

	if err := sc.Start(ctx, e); err != nil {
		e.Logger.Error(err.Error())
		os.Exit(1)
	}
}
