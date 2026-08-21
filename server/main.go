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
	"github.com/pressly/goose/v3"
)

type App struct {
	DB *sql.DB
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
		panic(err)
	}

	if err := goose.Up(db, "db/migrations"); err != nil {
		panic(err)
	}
	a.DB = db
	return nil
}

func main() {
	var err error

	ctx, cancel := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer cancel()

	app := &App{}
	err = app.init()
	defer app.DB.Close()

	if err != nil {
		log.Fatal(err)
	}

	e := echo.New()

	e.GET("/users/:id", app.getUser)
	e.POST("/users", app.createUser)

	sc := echo.StartConfig{Address: ":8080"}

	if err := sc.Start(ctx, e); err != nil {
		e.Logger.Error(err.Error())
		os.Exit(1)
	}
}
