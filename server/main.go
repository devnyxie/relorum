package main

import (
	"bufio"
	"context"
	"database/sql"
	"fmt"
	"log"
	"os"
	"os/exec"
	"os/signal"
	"strings"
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
	e.PATCH("/users/me/country", app.requireAuth(app.updateCountry))
	e.GET("/users/me/savings-goals", app.requireAuth(app.getSavingsGoals))
	e.POST("/users/me/savings-goals", app.requireAuth(app.createSavingsGoal))
	e.PATCH("/users/me/savings-goals/:id", app.requireAuth(app.updateSavingsGoal))
	e.DELETE("/users/me/savings-goals/:id", app.requireAuth(app.deleteSavingsGoal))
	e.POST("/users/me/savings-goals/:id/reset", app.requireAuth(app.resetSavingsGoal))
	e.POST("/users/me/savings-goals/:id/contribute", app.requireAuth(app.contributeSavingsGoal))
	e.PATCH("/users/me/categorization-opt-in", app.requireAuth(app.updateCategorizationOptIn))

	e.GET("/bank/aspsps", app.listBankASPSPs)
	e.POST("/bank/connect", app.requireAuth(app.connectBank))
	e.GET("/bank/callback", app.bankCallback)
	e.GET("/bank/status", app.requireAuth(app.getBankStatus))
	e.DELETE("/bank/connections/:id", app.requireAuth(app.disconnectBank))
	e.POST("/bank/sync", app.requireAuth(app.syncBank))
	e.GET("/bank/transactions", app.requireAuth(app.getBankTransactions))
	e.PATCH("/bank/transactions/:id", app.requireAuth(app.updateTransaction))
	e.POST("/bank/transactions/:id/report", app.requireAuth(app.reportTransaction))

	e.GET("/bank/expenses", app.requireAuth(app.getExpensesPage))
	e.GET("/bank/expenses/summary", app.requireAuth(app.getExpensesSummary))
	e.POST("/bank/expenses/recategorize", app.requireAuth(app.recategorizeHandler))

	e.GET("/items", app.requireAuth(app.getItems))
	e.POST("/items", app.requireAuth(app.createItem))
	e.GET("/items/bank-counterparties", app.requireAuth(app.getBankCounterparties))
	e.POST("/items/:id/log", app.requireAuth(app.logItemEvent))
	e.POST("/items/:id/extend", app.requireAuth(app.extendItemInterval))
	e.POST("/items/:id/backup", app.requireAuth(app.addBackupPurchase))
	e.PATCH("/items/:id/backup", app.requireAuth(app.setBackupCount))
	e.PATCH("/items/:id/history/:eventId", app.requireAuth(app.updateItemEvent))
	e.DELETE("/items/:id/history/:eventId", app.requireAuth(app.deleteItemEvent))
	e.PATCH("/items/:id", app.requireAuth(app.updateItem))
	e.DELETE("/items/:id", app.requireAuth(app.deleteItem))
	e.POST("/items/:id/bank-links", app.requireAuth(app.addBankLink))
	e.DELETE("/items/:id/bank-links/:linkId", app.requireAuth(app.removeBankLink))

	// Admin panel - gated by ADMIN_EMAIL (see server/admin.go), not just
	// requireAuth, since these routes read/write data shared across every
	// user or belong to every user (waitlist, reported transactions, debug
	// captures), not just the caller's own. Merchant categories are
	// read-only here - the pattern list lives in
	// server/merchant_categories_seed.go, edited via pull request.
	e.GET("/admin/waitlist", app.requireAuth(app.requireAdmin(app.listWaitlist)))
	e.GET("/admin/reported-transactions", app.requireAuth(app.requireAdmin(app.listReportedTransactions)))
	e.DELETE("/admin/reported-transactions/:id", app.requireAuth(app.requireAdmin(app.dismissReportedTransaction)))
	e.GET("/admin/debug/:kind", app.requireAuth(app.requireAdmin(app.getDebugResponse)))
	e.GET("/admin/debug/export", app.requireAuth(app.requireAdmin(app.exportEnableBanking)))
	e.GET("/admin/merchant-categories", app.requireAuth(app.requireAdmin(app.listMerchantCategories)))
	e.GET("/admin/merchant-categories/suggestions", app.requireAuth(app.requireAdmin(app.getCorrectionSuggestions)))

	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}
	sc := echo.StartConfig{Address: ":" + port}

	if err := sc.Start(ctx, e); err != nil {
		if strings.Contains(err.Error(), "address already in use") {
			printPortInUseHelp(port)
		} else {
			e.Logger.Error(err.Error())
		}
		os.Exit(1)
	}
}

// printPortInUseHelp turns the raw "address already in use" bind error into
// something actually actionable during local dev - who's holding the port,
// and the exact command to free it - instead of a bare error a developer
// then has to go look up lsof for themselves. Best-effort: lsof isn't
// guaranteed to exist (e.g. a minimal prod container), so this always
// falls back to a manual pointer rather than ever panicking on its own.
func printPortInUseHelp(port string) {
	type listener struct {
		pid, command string
	}
	var listeners []listener
	if out, err := exec.Command("lsof", "-nP", "-iTCP:"+port, "-sTCP:LISTEN").Output(); err == nil {
		seen := map[string]bool{}
		scanner := bufio.NewScanner(strings.NewReader(string(out)))
		scanner.Scan() // header row
		for scanner.Scan() {
			fields := strings.Fields(scanner.Text())
			if len(fields) < 2 || seen[fields[1]] {
				continue
			}
			seen[fields[1]] = true
			listeners = append(listeners, listener{pid: fields[1], command: fields[0]})
		}
	}

	fmt.Println()
	fmt.Printf("  Port %s is already in use - the server can't start.\n", port)
	if len(listeners) == 0 {
		fmt.Println("  Couldn't identify what's holding it (is lsof installed?).")
		fmt.Printf("  Find it with:  lsof -i :%s\n", port)
		fmt.Println()
		return
	}
	for _, l := range listeners {
		fmt.Printf("  → PID %s (%s)\n", l.pid, l.command)
	}
	fmt.Println()
	fmt.Println("  Kill it with:")
	pids := make([]string, len(listeners))
	for i, l := range listeners {
		pids[i] = l.pid
	}
	fmt.Printf("    kill %s\n", strings.Join(pids, " "))
	fmt.Println()
}
