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
	DB *sql.DB
	EB *EnableBankingClient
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

	// Optional: bank sync only works once Enable Banking credentials are
	// configured (see server/.env.example). Its absence shouldn't stop the
	// rest of the app from booting - bank.go's handlers return 503 until
	// it's set.
	eb, err := NewEnableBankingClientFromEnv()
	if err != nil {
		log.Printf("Bank sync disabled: %v", err)
	} else {
		a.EB = eb
	}

	// Dev-only, idempotent (see server/devseed.go). Never set in
	// production's env - absence is the safety gate.
	if os.Getenv("SEED_DEV_DATA") == "true" {
		if err := a.seedDevData(); err != nil {
			log.Printf("Dev data seed failed: %v", err)
		}
	}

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

	e := echo.New()

	// Cookies require an explicit origin - Echo panics at startup if
	// AllowOrigins contains "*" together with AllowCredentials: true.
	e.Use(middleware.CORSWithConfig(middleware.CORSConfig{
		AllowOrigins:     []string{frontendURL()},
		AllowCredentials: true,
	}))

	e.GET("/users/:id", app.getUser)
	e.POST("/waitlist", app.createWaitlistEntry)

	e.POST("/auth/signup", app.signup)
	e.POST("/auth/login", app.login)
	e.POST("/auth/logout", app.logout)
	e.GET("/auth/me", app.requireAuth(app.me))
	e.PATCH("/users/me/currency", app.requireAuth(app.updateCurrency))

	e.GET("/bank/aspsps", app.listBankASPSPs)
	e.POST("/bank/connect", app.requireAuth(app.connectBank))
	e.GET("/bank/callback", app.bankCallback)
	e.GET("/bank/status", app.requireAuth(app.getBankStatus))
	e.POST("/bank/sync", app.requireAuth(app.syncBank))
	e.GET("/bank/debug/:kind", app.requireAuth(app.getDebugResponse))
	e.GET("/bank/transactions", app.requireAuth(app.getBankTransactions))

	e.GET("/bank/expenses", app.requireAuth(app.getExpensesPage))
	e.GET("/bank/expenses/summary", app.requireAuth(app.getExpensesSummary))
	e.POST("/bank/expenses/recategorize", app.requireAuth(app.recategorizeHandler))

	e.GET("/items", app.requireAuth(app.getItems))
	e.POST("/items", app.requireAuth(app.createItem))
	e.GET("/items/bank-counterparties", app.requireAuth(app.getBankCounterparties))
	e.POST("/items/:id/log", app.requireAuth(app.logItemEvent))
	e.PATCH("/items/:id", app.requireAuth(app.updateItem))
	e.DELETE("/items/:id", app.requireAuth(app.deleteItem))
	e.POST("/items/:id/bank-links", app.requireAuth(app.addBankLink))
	e.DELETE("/items/:id/bank-links/:linkId", app.requireAuth(app.removeBankLink))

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
