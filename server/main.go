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

	"github.com/devnyxie/relorum/accounts"
	"github.com/devnyxie/relorum/admin"
	"github.com/devnyxie/relorum/auth"
	"github.com/devnyxie/relorum/balance"
	"github.com/devnyxie/relorum/bank"
	"github.com/devnyxie/relorum/config"
	"github.com/devnyxie/relorum/customicons"
	"github.com/devnyxie/relorum/debug"
	"github.com/devnyxie/relorum/demo"
	"github.com/devnyxie/relorum/expenses"
	"github.com/devnyxie/relorum/fsq"
	"github.com/devnyxie/relorum/fx"
	"github.com/devnyxie/relorum/goals"
	"github.com/devnyxie/relorum/income"
	"github.com/devnyxie/relorum/mail"
	"github.com/devnyxie/relorum/merchants"
	"github.com/devnyxie/relorum/oauth"
	"github.com/devnyxie/relorum/objectstore"
	"github.com/devnyxie/relorum/payments"
	"github.com/devnyxie/relorum/tags"
	"github.com/devnyxie/relorum/user"
	"github.com/devnyxie/relorum/waitlist"
	_ "github.com/jackc/pgx/v5/stdlib"
	"github.com/joho/godotenv"
	"github.com/labstack/echo/v5"
	"github.com/labstack/echo/v5/middleware"
	"github.com/pressly/goose/v3"
)

// App composes every domain package's service and holds the process-wide
// DB handle - items.go and the demo seeder both run raw SQL directly against
// App.DB, so that field stays here rather than moving behind a package
// boundary.
type App struct {
	DB          *sql.DB
	Auth        *auth.Service
	OAuth       *oauth.Service
	User        *user.Service
	Admin       *admin.Service
	Debug       *debug.Service
	Waitlist    *waitlist.Service
	Goals       *goals.Service
	Accounts    *accounts.Service
	Tags        *tags.Service
	Income      *income.Service
	Merchants   *merchants.Service
	FSQ         *fsq.Service
	FX          *fx.Service
	Payments    *payments.Service
	Bank        *bank.Service
	Expenses    *expenses.Service
	CustomIcons *customicons.Service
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

	// Best-effort: unsequenced rows only degrade same-day ordering, which
	// isn't worth refusing to boot over.
	if err := balance.ResequenceUnsequenced(db); err != nil {
		log.Printf("Sequencing transactions failed: %v", err)
	}

	a.Auth = auth.NewService(db)
	a.OAuth = oauth.NewService(db)

	// Optional: Google/GitHub sign-in only work once their OAuth
	// credentials are configured (see server/.env.example). Their absence
	// shouldn't stop the rest of the app from booting - the corresponding
	// Start/Callback handlers return 503 until each is set, same pattern
	// as server/bank's EB client.
	google, err := oauth.NewGoogleClientFromEnv()
	if err != nil {
		log.Printf("Google sign-in disabled: %v", err)
	}
	github, err := oauth.NewGitHubClientFromEnv()
	if err != nil {
		log.Printf("GitHub sign-in disabled: %v", err)
	}
	a.User = user.NewService(db, a.Auth, a.OAuth, google, github, mail.FromEnv())
	a.Admin = admin.NewService(db)
	a.Debug = debug.NewService(db)
	a.Waitlist = waitlist.NewService(db)
	a.FX = fx.NewService(db)
	a.Goals = goals.NewService(db, a.FX)
	a.Accounts = accounts.NewService(db, a.FX)
	a.Tags = tags.NewService(db)
	a.Income = income.NewService(db)
	a.Merchants = merchants.NewService(db)

	fsqFallbackEnabled := os.Getenv("FSQ_FALLBACK_ENABLED") == "true"
	a.FSQ = fsq.NewService(db, fsqFallbackEnabled)
	a.Payments = payments.NewService(db)

	// Optional: bank sync only works once Enable Banking credentials are
	// configured (see server/.env.example). Its absence shouldn't stop the
	// rest of the app from booting - server/bank's handlers return 503
	// until it's set.
	eb, err := bank.NewEnableBankingClientFromEnv()
	if err != nil {
		log.Printf("Bank sync disabled: %v", err)
	}
	a.Bank = bank.NewService(db, eb, a.Merchants, a.FSQ, a.Payments, a.Debug)

	a.Expenses = expenses.NewService(db, a.Goals, a.FSQ, a.Payments, a.FX)
	if err := a.Expenses.FailInterruptedRecategorizeRuns(); err != nil {
		log.Printf("Clearing interrupted recategorize runs failed: %v", err)
	}
	if err := a.Bank.FailInterruptedSyncRuns(); err != nil {
		log.Printf("Clearing interrupted bank sync runs failed: %v", err)
	}

	// Optional: custom icon uploads only work once MinIO is configured (see
	// server/.env.example, docker-compose.yml's minio service). Its absence
	// shouldn't stop the rest of the app from booting - customicons'
	// handlers return 503 until it's set. Declaring `store` as the
	// customicons.Store interface (not *objectstore.MinioStore) before the
	// assignment matters: a nil *MinioStore boxed into a non-nil Store
	// interface value would not compare equal to nil, silently defeating
	// every handler's `if s.Store == nil` guard.
	var store customicons.Store
	if minioStore, err := objectstore.NewMinioStoreFromEnv("custom-icons"); err != nil {
		log.Printf("Object storage disabled (custom icon uploads unavailable): %v", err)
	} else {
		store = minioStore
	}
	a.CustomIcons = customicons.NewService(db, store)

	// Un-gated every boot, unlike AutoLoadFSQPlacesIfEmpty's "only if
	// empty" - must reflect merchants/seed.go's current contents after
	// every deploy, and it's cheap at this table's size (see
	// payments.SyncMerchantCatalog). Best-effort: a failure here only
	// means merchant_id stays unpopulated this boot (fingerprint
	// clustering itself is unaffected), so it must not block startup.
	if err := a.Payments.SyncMerchantCatalog(); err != nil {
		log.Printf("Merchant catalog sync failed: %v", err)
	}

	// Best-effort, idempotent (see server/fsq) - only does real work the
	// first time fsq_places is empty (typically right after a migration
	// reset), and never fails init() if the local dataset or the load
	// itself isn't available.
	a.FSQ.AutoLoadFSQPlacesIfEmpty()

	// Dev-only, idempotent. Never set in production's env - absence is the
	// safety gate.
	if os.Getenv("SEED_DEV_DATA") == "true" {
		if err := a.demoSeeder().Seed(); err != nil {
			log.Printf("Dev data seed failed: %v", err)
		}
	}

	return nil
}

func (a *App) demoSeeder() demo.Seeder {
	return demo.Seeder{DB: a.DB, Bank: a.Bank}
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

	// `go run . migrate` only applies migrations (init does) and exits.
	if len(os.Args) > 1 && os.Args[1] == "migrate" {
		return
	}

	// `go run . reseed-demo` rebuilds the demo accounts with history
	// current to today, then exits.
	if len(os.Args) > 1 && os.Args[1] == "reseed-demo" {
		if os.Getenv("SEED_DEV_DATA") != "true" {
			log.Fatal("reseed-demo needs SEED_DEV_DATA=true - it never runs outside development")
		}
		if err := app.demoSeeder().Reset(); err != nil {
			log.Fatalf("Resetting demo accounts: %v", err)
		}
		if err := app.demoSeeder().Seed(); err != nil {
			log.Fatalf("Seeding demo accounts: %v", err)
		}
		return
	}

	e := echo.New()

	// Cookies require an explicit origin - Echo panics at startup if
	// AllowOrigins contains "*" together with AllowCredentials: true.
	e.Use(middleware.CORSWithConfig(middleware.CORSConfig{
		AllowOrigins:     config.AllowedOrigins(),
		AllowCredentials: true,
	}))

	e.GET("/users/:id", app.User.GetUser)
	e.POST("/waitlist", app.Waitlist.CreateEntry)

	e.POST("/auth/signup", app.User.Signup)
	e.POST("/auth/login", app.User.Login)
	e.POST("/auth/logout", app.User.Logout)
	e.POST("/auth/verify-email", app.User.VerifyEmail)
	e.POST("/auth/verify-email/resend", app.User.ResendVerification)
	e.POST("/auth/password/forgot", app.User.ForgotPassword)
	e.POST("/auth/password/reset", app.User.ResetPassword)
	e.POST("/auth/reauth", app.Auth.RequireAuth(app.User.Reauthenticate))
	e.GET("/auth/me", app.Auth.RequireAuth(app.User.Me))
	e.GET("/auth/google/start", app.User.GoogleStart)
	e.GET("/auth/google/callback", app.User.GoogleCallback)
	e.GET("/auth/github/start", app.User.GitHubStart)
	e.GET("/auth/github/callback", app.User.GitHubCallback)
	e.PATCH("/users/me/primary-currency", app.Auth.RequireAuth(app.User.UpdatePrimaryCurrency))
	e.GET("/currencies", app.User.ListCurrencies)
	e.PATCH("/users/me/timezone", app.Auth.RequireAuth(app.User.UpdateTimezone))
	e.PATCH("/users/me/country", app.Auth.RequireAuth(app.User.UpdateCountry))
	e.PATCH("/users/me/flexible-cushion", app.Auth.RequireAuth(app.User.UpdateFlexibleCushion))
	e.GET("/users/me/income-sources", app.Auth.RequireAuth(app.Income.GetIncomeSources))
	e.GET("/users/me/income-sources/suggestions", app.Auth.RequireAuth(app.Income.GetIncomeSuggestions))
	e.POST("/users/me/income-sources", app.Auth.RequireAuth(app.Income.CreateIncomeSource))
	e.PUT("/users/me/income-sources/:id", app.Auth.RequireAuth(app.Income.UpdateIncomeSource))
	e.DELETE("/users/me/income-sources/:id", app.Auth.RequireAuth(app.Income.DeleteIncomeSource))
	e.PATCH("/users/me/last-seen-version", app.Auth.RequireAuth(app.User.UpdateLastSeenVersion))
	e.POST("/users/me/setup/complete", app.Auth.RequireAuth(app.User.CompleteSetup))
	e.GET("/users/me/accounts", app.Auth.RequireAuth(app.Accounts.GetAccounts))
	e.POST("/users/me/accounts", app.Auth.RequireAuth(app.Accounts.CreateAccount))
	e.PATCH("/users/me/accounts/:id", app.Auth.RequireAuth(app.Accounts.UpdateAccount))
	e.PUT("/users/me/accounts/:id/balance", app.Auth.RequireAuth(app.Accounts.SetAccountBalance))
	e.GET("/users/me/accounts/:id/balances", app.Auth.RequireAuth(app.Accounts.GetAccountBalances))
	e.PUT("/users/me/accounts/:id/color", app.Auth.RequireAuth(app.Accounts.SetAccountColor))
	e.DELETE("/users/me/accounts/:id", app.Auth.RequireAuth(app.Accounts.DeleteAccount))
	e.GET("/users/me/goals", app.Auth.RequireAuth(app.Goals.GetGoals))
	e.POST("/users/me/goals", app.Auth.RequireAuth(app.Goals.CreateGoal))
	e.PATCH("/users/me/goals/:id", app.Auth.RequireAuth(app.Goals.UpdateGoal))
	e.DELETE("/users/me/goals/:id", app.Auth.RequireAuth(app.Goals.DeleteGoal))
	e.POST("/users/me/goals/:id/contribute", app.Auth.RequireAuth(app.Goals.ContributeGoal))
	e.PUT("/users/me/goals/:id/holdings", app.Auth.RequireAuth(app.Goals.SetGoalHoldings))
	e.PUT("/users/me/goals/:id/schedule", app.Auth.RequireAuth(app.Goals.SetGoalSchedule))
	e.POST("/users/me/goals/:id/schedule/pause", app.Auth.RequireAuth(app.Goals.PauseGoalSchedule))
	e.POST("/users/me/goals/:id/complete", app.Auth.RequireAuth(app.Goals.CompleteGoal))
	e.DELETE("/users/me/goals/:id/complete", app.Auth.RequireAuth(app.Goals.ReopenGoal))
	e.PATCH("/users/me/preferences", app.Auth.RequireAuth(app.User.UpdatePreferences))
	e.GET("/users/me/security", app.Auth.RequireAuth(app.User.GetAccountSecurity))
	e.PATCH("/users/me/profile", app.Auth.RequireAuth(app.User.UpdateProfile))
	e.PUT("/users/me/password", app.Auth.RequireAuth(app.User.ChangePassword))
	e.DELETE("/users/me/logins/:provider", app.Auth.RequireAuth(app.User.UnlinkLogin))
	e.DELETE("/users/me", app.Auth.RequireAuth(app.deleteAccount))

	e.GET("/bank/aspsps", app.Bank.ListBankASPSPs)
	e.POST("/bank/connect", app.Auth.RequireAuth(app.Bank.ConnectBank))
	e.GET("/bank/callback", app.Bank.BankCallback)
	e.GET("/bank/status", app.Auth.RequireAuth(app.Bank.GetBankStatus))
	e.DELETE("/bank/connections/:id", app.Auth.RequireAuth(app.Bank.DisconnectBank))
	e.PATCH("/bank/connections/:id", app.Auth.RequireAuth(app.Bank.RenameBankConnection))
	e.POST("/bank/sync", app.Auth.RequireAuth(app.Bank.StartSync))
	e.POST("/bank/connections/:id/sync", app.Auth.RequireAuth(app.Bank.StartConnectionSync))
	e.GET("/bank/sync/:id", app.Auth.RequireAuth(app.Bank.GetSyncRun))
	e.GET("/bank/transactions", app.Auth.RequireAuth(app.Bank.GetBankTransactions))
	e.PATCH("/bank/transactions/:id", app.Auth.RequireAuth(app.Expenses.UpdateTransaction))
	e.POST("/bank/transactions/:id/report", app.Auth.RequireAuth(app.Expenses.ReportTransaction))

	e.GET("/bank/expenses", app.Auth.RequireAuth(app.Expenses.GetExpensesPage))
	e.GET("/bank/expenses/export", app.Auth.RequireAuth(app.Expenses.ExportExpenses))
	e.GET("/bank/expenses/summary", app.Auth.RequireAuth(app.Expenses.GetExpensesSummary))
	e.GET("/users/me/money", app.Auth.RequireAuth(app.Expenses.GetMoney))
	e.POST("/bank/expenses/recategorize", app.Auth.RequireAuth(app.Expenses.StartRecategorize))
	e.GET("/bank/expenses/recategorize/:id", app.Auth.RequireAuth(app.Expenses.GetRecategorizeRun))

	// See docs/ideas/pattern-recognizer.md - server/payments (clustering
	// engine + these handlers).
	e.GET("/payment-series", app.Auth.RequireAuth(app.Payments.GetPaymentSeries))
	e.POST("/payment-series/dismiss", app.Auth.RequireAuth(app.Payments.DismissPaymentSeriesBatch))
	e.POST("/payment-series/:id/dismiss", app.Auth.RequireAuth(app.Payments.DismissPaymentSeries))
	e.POST("/payment-series/:id/restore", app.Auth.RequireAuth(app.Payments.RestorePaymentSeries))
	e.POST("/payment-series/:id/categorize", app.Auth.RequireAuth(app.Payments.CategorizePaymentSeries))

	e.GET("/items", app.Auth.RequireAuth(app.getItems))
	e.POST("/items", app.Auth.RequireAuth(app.createItem))
	e.GET("/items/bank-payees", app.Auth.RequireAuth(app.getBankPayees))
	e.GET("/items/bank-payees/bills/:seriesId", app.Auth.RequireAuth(app.getBankBillPick))
	e.POST("/items/:id/rules", app.Auth.RequireAuth(app.addItemRule))
	e.DELETE("/items/:id/rules/:ruleId", app.Auth.RequireAuth(app.removeItemRule))
	e.POST("/items/:id/charges", app.Auth.RequireAuth(app.assignItemCharges))
	e.POST("/items/:id/log", app.Auth.RequireAuth(app.logItemEvent))
	e.POST("/items/:id/cancellation", app.Auth.RequireAuth(app.cancelSubscription))
	e.DELETE("/items/:id/cancellation", app.Auth.RequireAuth(app.undoCancelSubscription))
	e.POST("/items/:id/resubscribe", app.Auth.RequireAuth(app.resubscribe))
	e.POST("/items/:id/extend", app.Auth.RequireAuth(app.extendItemInterval))
	e.POST("/items/:id/backup", app.Auth.RequireAuth(app.addStockPurchase))
	e.PATCH("/items/:id/backup", app.Auth.RequireAuth(app.adjustStockCount))
	e.PATCH("/items/:id/history/:eventId", app.Auth.RequireAuth(app.updateItemEvent))
	e.DELETE("/items/:id/history/:eventId", app.Auth.RequireAuth(app.deleteItemEvent))
	e.PATCH("/items/:id", app.Auth.RequireAuth(app.updateItem))
	e.DELETE("/items/:id", app.Auth.RequireAuth(app.deleteItem))
	e.POST("/items/bulk-delete", app.Auth.RequireAuth(app.bulkDeleteItems))
	e.PATCH("/items/:id/icon", app.Auth.RequireAuth(app.setItemIcon))
	e.POST("/items/:id/view", app.Auth.RequireAuth(app.markItemViewed))
	e.PUT("/items/:id/pin", app.Auth.RequireAuth(app.setItemPinned))
	e.PUT("/items/:id/tags", app.Auth.RequireAuth(app.setItemTags))

	e.GET("/tags", app.Auth.RequireAuth(app.Tags.GetTags))
	e.POST("/tags", app.Auth.RequireAuth(app.Tags.CreateTag))
	e.PATCH("/tags/:id", app.Auth.RequireAuth(app.Tags.UpdateTag))
	e.DELETE("/tags/:id", app.Auth.RequireAuth(app.Tags.DeleteTag))

	e.POST("/custom-icons", app.Auth.RequireAuth(app.CustomIcons.Upload))
	e.GET("/custom-icons", app.Auth.RequireAuth(app.CustomIcons.List))
	e.GET("/custom-icons/:id/image", app.Auth.RequireAuth(app.CustomIcons.ServeImage))
	e.DELETE("/custom-icons/:id", app.Auth.RequireAuth(app.CustomIcons.Delete))

	// Admin panel - gated by ADMIN_EMAIL (auth.IsAdminEmail), since these
	// routes touch data across every user, not just the caller's own.
	// Merchant categories are read-only; the pattern list lives in
	// server/merchants/seed.go, edited via pull request.
	e.GET("/admin/waitlist", app.Auth.RequireAuth(app.Admin.RequireAdmin(app.Admin.ListWaitlist)))
	e.GET("/admin/reported-transactions", app.Auth.RequireAuth(app.Admin.RequireAdmin(app.Admin.ListReportedTransactions)))
	e.DELETE("/admin/reported-transactions/:id", app.Auth.RequireAuth(app.Admin.RequireAdmin(app.Admin.DismissReportedTransaction)))
	e.GET("/admin/debug/:kind", app.Auth.RequireAuth(app.Admin.RequireAdmin(app.Debug.Get)))
	e.GET("/admin/debug/export", app.Auth.RequireAuth(app.Admin.RequireAdmin(app.Bank.ExportEnableBanking)))
	e.GET("/admin/merchant-categories", app.Auth.RequireAuth(app.Admin.RequireAdmin(app.Merchants.ListMerchantCategories)))
	e.GET("/admin/merchant-categories/suggestions", app.Auth.RequireAuth(app.Admin.RequireAdmin(app.Merchants.GetCorrectionSuggestions)))
	e.GET("/admin/fsq-places/dry-run", app.Auth.RequireAuth(app.Admin.RequireAdmin(app.FSQ.DryRunFSQMatches)))
	e.GET("/admin/fx", app.Auth.RequireAuth(app.Admin.RequireAdmin(app.FX.Status)))

	app.FX.Start(ctx)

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

// printPortInUseHelp turns "address already in use" into something
// actionable during local dev - who's holding the port, and the command
// to free it. Best-effort: falls back to a manual pointer if lsof isn't
// available (e.g. a minimal prod container).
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
