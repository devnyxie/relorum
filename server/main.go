package main

import (
	"bufio"
	"context"
	"database/sql"
	"fmt"
	"io"
	"log"
	"os"
	"os/exec"
	"os/signal"
	"strings"
	"syscall"

	"github.com/devnyxie/relorum/accounts"
	"github.com/devnyxie/relorum/auth"
	"github.com/devnyxie/relorum/avatars"
	"github.com/devnyxie/relorum/balance"
	"github.com/devnyxie/relorum/bank"
	"github.com/devnyxie/relorum/customicons"
	schema "github.com/devnyxie/relorum/db"
	"github.com/devnyxie/relorum/expenses"
	"github.com/devnyxie/relorum/fsq"
	"github.com/devnyxie/relorum/fx"
	"github.com/devnyxie/relorum/income"
	"github.com/devnyxie/relorum/instance"
	"github.com/devnyxie/relorum/items"
	"github.com/devnyxie/relorum/labels"
	"github.com/devnyxie/relorum/mail"
	"github.com/devnyxie/relorum/merchants"
	"github.com/devnyxie/relorum/notes"
	"github.com/devnyxie/relorum/oauth"
	"github.com/devnyxie/relorum/payments"
	"github.com/devnyxie/relorum/photos"
	"github.com/devnyxie/relorum/refunds"
	"github.com/devnyxie/relorum/tags"
	"github.com/devnyxie/relorum/user"
	"github.com/devnyxie/relorum/wishes"
	"github.com/google/uuid"
	_ "github.com/jackc/pgx/v5/stdlib"
	"github.com/joho/godotenv"
	"github.com/labstack/echo/v5"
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
	Instance    *instance.Service
	Wishes      *wishes.Service
	ItemPhotos  photos.Handlers
	Accounts    *accounts.Service
	Notes       *notes.Service
	Refunds     *refunds.Service
	Tags        *tags.Service
	Income      *income.Service
	Labels      *labels.Service
	Merchants   *merchants.Service
	FSQ         *fsq.Service
	FX          *fx.Service
	Payments    *payments.Service
	Bank        *bank.Service
	Expenses    *expenses.Service
	CustomIcons *customicons.Service
	Avatars     *avatars.Service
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

	if err := schema.Migrate(db); err != nil {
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
	mailer := mail.FromEnv()
	a.User = user.NewService(db, a.Auth, a.OAuth, google, github, mailer)
	a.FX = fx.NewService(db)
	a.Wishes = wishes.NewService(db, a.FX)
	a.ItemPhotos = photos.Handlers{DB: db, Table: photos.Items, Respond: a.respondItem}
	a.Accounts = accounts.NewService(db, a.FX)
	a.Notes = notes.NewService(db)
	a.Refunds = refunds.NewService(db)
	// Best-effort: refunds left unlinked can still be linked by hand.
	if err := a.Refunds.LinkReferenced(uuid.NullUUID{}); err != nil {
		log.Printf("Linking refunds failed: %v", err)
	}
	a.Tags = tags.NewService(db)
	a.Income = income.NewService(db)
	a.Labels = labels.NewService(db)
	a.Merchants = merchants.NewService(db)

	a.FSQ = fsq.NewService(db)
	a.Payments = payments.NewService(db)

	// Optional: bank sync only works once Enable Banking credentials are
	// configured (see server/.env.example). Its absence shouldn't stop the
	// rest of the app from booting - server/bank's handlers return 503
	// until it's set.
	eb, err := bank.NewEnableBankingClientFromEnv()
	if err != nil {
		log.Printf("Bank sync disabled: %v", err)
	}
	a.Bank = bank.NewService(db, eb, a.Merchants, a.FSQ, a.Payments)
	a.Instance = &instance.Service{DB: db, Version: version, Features: instance.Features{
		Bank: eb != nil, Mail: mailer != nil, Google: google != nil, GitHub: github != nil,
	}}

	a.Expenses = expenses.NewService(db, a.Wishes, a.FSQ, a.Payments, a.FX)
	if err := a.Expenses.FailInterruptedRecategorizeRuns(); err != nil {
		log.Printf("Clearing interrupted recategorize runs failed: %v", err)
	}
	if err := a.Bank.FailInterruptedSyncRuns(); err != nil {
		log.Printf("Clearing interrupted bank sync runs failed: %v", err)
	}

	a.CustomIcons = customicons.NewService(db)
	a.Avatars = avatars.NewService(db)

	// Runs every boot: must reflect merchants/seed.go's current contents after
	// every deploy, and it's cheap at this table's size (see
	// payments.SyncMerchantCatalog). Best-effort: a failure here only
	// means merchant_id stays unpopulated this boot (fingerprint
	// clustering itself is unaffected), so it must not block startup.
	if err := a.Payments.SyncMerchantCatalog(); err != nil {
		log.Printf("Merchant catalog sync failed: %v", err)
	}
	// Best-effort like the catalog: charges a changed rule now matches
	// arrive on boot instead of waiting for the next sync.
	if err := items.ApplyRulesForAll(db); err != nil {
		log.Printf("Applying item rules failed: %v", err)
	}

	// Dev-only, idempotent. Never set in production's env - absence is the
	// safety gate.
	if os.Getenv("SEED_DEV_DATA") == "true" {
		if err := a.demoSeeder().Seed(); err != nil {
			log.Printf("Dev data seed failed: %v", err)
		}
	}

	return nil
}

func main() {
	ctx, cancel := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer cancel()

	if len(os.Args) > 1 {
		switch os.Args[1] {
		case "version":
			fmt.Println(version)
			return
		case "help", "-h", "--help":
			fmt.Println(usage)
			return
		}
	}

	// A command prints its own result; the services' startup notes would
	// bury it.
	if len(os.Args) > 1 {
		log.SetOutput(io.Discard)
	}
	app := &App{}
	err := app.init()
	log.SetOutput(os.Stderr)
	if err != nil {
		log.Printf("Failed to initialize app: %v", err)
		os.Exit(1)
	}

	defer app.DB.Close()

	if len(os.Args) > 1 {
		if err := app.runCommand(os.Args[1], os.Args[2:]); err != nil {
			log.Fatal(err)
		}
		return
	}

	e := echo.New()
	// The API sits behind the web app's /api proxy (and often a reverse
	// proxy too); forwarded client IPs are only trusted from private and
	// loopback addresses, which is where those proxies live.
	e.IPExtractor = echo.ExtractIPFromXFFHeader()

	// For container health checks: up, and the database answers.
	e.GET("/healthz", func(c *echo.Context) error {
		if err := app.DB.PingContext(c.Request().Context()); err != nil {
			return c.String(503, "database unreachable")
		}
		return c.String(200, "ok")
	})
	e.GET("/instance", app.Instance.Status)
	e.GET("/instance/invites/preview", app.Instance.PreviewInvite)
	owner := func(h echo.HandlerFunc) echo.HandlerFunc { return app.Auth.RequireAuth(app.Instance.RequireOwner(h)) }
	manager := func(h echo.HandlerFunc) echo.HandlerFunc { return app.Auth.RequireAuth(app.Instance.RequireManager(h)) }
	e.GET("/instance/invites", manager(app.Instance.ListInvites))
	e.POST("/instance/invites", manager(app.Instance.HandleCreateInvite))
	e.DELETE("/instance/invites/:id", manager(app.Instance.RevokeInvite))
	e.GET("/instance/members", manager(app.Instance.ListMembers))
	e.DELETE("/instance/members/:id", manager(app.removeMember))
	e.PUT("/instance/members/:id/role", owner(app.Instance.UpdateMemberRole))
	e.POST("/instance/mail/test", manager(app.User.HandleSendTestEmail))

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
	e.POST("/users/me/income-sources/suggestions/dismissals", app.Auth.RequireAuth(app.Income.DismissSuggestion))
	e.GET("/users/me/income-sources/payments", app.Auth.RequireAuth(app.Income.GetPaymentChoices))
	e.POST("/users/me/income-sources", app.Auth.RequireAuth(app.Income.CreateIncomeSource))
	e.PUT("/users/me/income-sources/:id", app.Auth.RequireAuth(app.Income.UpdateIncomeSource))
	e.DELETE("/users/me/income-sources/:id", app.Auth.RequireAuth(app.Income.DeleteIncomeSource))
	e.PUT("/users/me/income-sources/:id/answers", app.Auth.RequireAuth(app.Income.AnswerPay))
	e.PATCH("/users/me/last-seen-version", app.Auth.RequireAuth(app.User.UpdateLastSeenVersion))
	e.POST("/users/me/setup/complete", app.Auth.RequireAuth(app.User.CompleteSetup))
	e.GET("/users/me/accounts", app.Auth.RequireAuth(app.Accounts.GetAccounts))
	e.POST("/users/me/accounts", app.Auth.RequireAuth(app.Accounts.CreateAccount))
	e.PATCH("/users/me/accounts/:id", app.Auth.RequireAuth(app.Accounts.UpdateAccount))
	e.PUT("/users/me/accounts/:id/balance", app.Auth.RequireAuth(app.Accounts.SetAccountBalance))
	e.GET("/users/me/accounts/:id/balances", app.Auth.RequireAuth(app.Accounts.GetAccountBalances))
	e.GET("/users/me/accounts/:id/history", app.Auth.RequireAuth(app.Accounts.GetAccountHistory))
	e.PUT("/users/me/accounts/:id/color", app.Auth.RequireAuth(app.Accounts.SetAccountColor))
	e.DELETE("/users/me/accounts/:id", app.Auth.RequireAuth(app.Accounts.DeleteAccount))
	e.POST("/transactions", app.Auth.RequireAuth(app.Accounts.CreateTransaction))
	e.PUT("/transactions/:id", app.Auth.RequireAuth(app.Accounts.UpdateTransaction))
	e.DELETE("/transactions/:id", app.Auth.RequireAuth(app.Accounts.DeleteLoggedTransaction))
	e.PUT("/transactions/:id/note", app.Auth.RequireAuth(app.Notes.PutNote))
	e.GET("/transactions/:id/refunds", app.Auth.RequireAuth(app.Refunds.GetRefunds))
	e.GET("/transactions/:id/refund-candidates", app.Auth.RequireAuth(app.Refunds.GetCandidates))
	e.PUT("/transactions/:id/refunds/:other", app.Auth.RequireAuth(app.Refunds.PutRefund))
	e.POST("/transactions/:id/cash-refunds", app.Auth.RequireAuth(app.Accounts.CreateCashRefund))
	e.DELETE("/transactions/:id/refunds/:other", app.Auth.RequireAuth(app.Refunds.DeleteRefund))
	e.GET("/users/me/wishes", app.Auth.RequireAuth(app.Wishes.GetWishes))
	e.POST("/users/me/wishes", app.Auth.RequireAuth(app.Wishes.CreateWish))
	e.PATCH("/users/me/wishes/:id", app.Auth.RequireAuth(app.Wishes.UpdateWish))
	e.DELETE("/users/me/wishes/:id", app.Auth.RequireAuth(app.Wishes.DeleteWish))
	e.PUT("/users/me/wishes/:id/position", app.Auth.RequireAuth(app.Wishes.MoveWish))
	e.POST("/users/me/wishes/:id/prices", app.Auth.RequireAuth(app.Wishes.SetPrice))
	e.POST("/users/me/wishes/:id/contribute", app.Auth.RequireAuth(app.Wishes.Contribute))
	e.PUT("/users/me/wishes/:id/holdings", app.Auth.RequireAuth(app.Wishes.SetHoldings))
	e.PUT("/users/me/wishes/:id/schedule", app.Auth.RequireAuth(app.Wishes.SetSchedule))
	e.POST("/users/me/wishes/:id/schedule/pause", app.Auth.RequireAuth(app.Wishes.PauseSchedule))
	e.POST("/users/me/wishes/:id/outcome", app.Auth.RequireAuth(app.Wishes.Decide))
	e.DELETE("/users/me/wishes/:id/outcome", app.Auth.RequireAuth(app.Wishes.Reopen))
	e.PUT("/users/me/wishes/:id/outcome/purchase", app.Auth.RequireAuth(app.Wishes.SetPurchase))
	e.POST("/users/me/wishes/:id/outcome/undo", app.Auth.RequireAuth(app.Wishes.UndoDecision))
	e.DELETE("/users/me/wishes/:id/saving", app.Auth.RequireAuth(app.Wishes.StopSaving))
	e.PUT("/users/me/wishes/:id/photo", app.Auth.RequireAuth(app.Wishes.Photos.Set))
	e.DELETE("/users/me/wishes/:id/photo", app.Auth.RequireAuth(app.Wishes.Photos.Delete))
	e.GET("/users/me/wishes/:id/photo/:size", app.Auth.RequireAuth(app.Wishes.Photos.Serve))
	e.PATCH("/users/me/preferences", app.Auth.RequireAuth(app.User.UpdatePreferences))
	e.GET("/users/me/security", app.Auth.RequireAuth(app.User.GetAccountSecurity))
	e.PATCH("/users/me/profile", app.Auth.RequireAuth(app.User.UpdateProfile))
	e.PUT("/users/me/password", app.Auth.RequireAuth(app.User.ChangePassword))
	e.PUT("/users/me/avatar", app.Auth.RequireAuth(app.Avatars.Upload))
	e.DELETE("/users/me/avatar", app.Auth.RequireAuth(app.Avatars.Delete))
	e.GET("/users/:id/avatar", app.Auth.RequireAuth(app.Avatars.Serve))
	e.POST("/users/me/email", app.Auth.RequireAuth(app.User.ChangeEmail))
	e.POST("/users/me/email/confirm", app.Auth.RequireAuth(app.User.ConfirmEmailChange))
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
	e.GET("/bank/transactions/:id/similar", app.Auth.RequireAuth(app.Expenses.GetSimilar))
	e.GET("/bank/transactions/:id/similar/:match", app.Auth.RequireAuth(app.Expenses.GetSimilarTransactions))
	e.POST("/bank/label-batches/:id/undo", app.Auth.RequireAuth(app.Labels.UndoBatch))
	e.GET("/bank/label-rules", app.Auth.RequireAuth(app.Labels.GetRules))
	e.PUT("/bank/label-rules/:id", app.Auth.RequireAuth(app.Labels.PutRule))
	e.DELETE("/bank/label-rules/:id", app.Auth.RequireAuth(app.Labels.DeleteRule))

	e.GET("/bank/expenses", app.Auth.RequireAuth(app.Expenses.GetExpensesPage))
	e.GET("/bank/expenses/export", app.Auth.RequireAuth(app.Expenses.ExportExpenses))
	e.GET("/bank/expenses/summary", app.Auth.RequireAuth(app.Expenses.GetExpensesSummary))
	e.GET("/bank/expenses/merchants", app.Auth.RequireAuth(app.Expenses.GetExpensesMerchants))
	e.GET("/users/me/money", app.Auth.RequireAuth(app.Expenses.GetMoney))
	e.POST("/bank/expenses/recategorize", app.Auth.RequireAuth(app.Expenses.StartRecategorize))
	e.GET("/bank/expenses/recategorize/:id", app.Auth.RequireAuth(app.Expenses.GetRecategorizeRun))

	// server/payments: the recurring-payment clustering engine and its handlers.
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
	e.PATCH("/items/:id/rules/:ruleId", app.Auth.RequireAuth(app.updateItemRule))
	e.POST("/items/:id/questions/:transactionId", app.Auth.RequireAuth(app.answerItemQuestion))
	e.POST("/items/:id/charges", app.Auth.RequireAuth(app.assignItemCharges))
	e.POST("/items/:id/log", app.Auth.RequireAuth(app.logItemEvent))
	e.POST("/items/:id/ending", app.Auth.RequireAuth(app.endItem))
	e.PUT("/items/:id/ending", app.Auth.RequireAuth(app.changeItemEnding))
	e.DELETE("/items/:id/ending", app.Auth.RequireAuth(app.removeItemEnding))
	e.POST("/items/:id/resume", app.Auth.RequireAuth(app.resumeItem))
	e.POST("/items/:id/extend", app.Auth.RequireAuth(app.extendItemInterval))
	e.POST("/items/:id/backup", app.Auth.RequireAuth(app.addStockPurchase))
	e.PATCH("/items/:id/backup", app.Auth.RequireAuth(app.adjustStockCount))
	e.PATCH("/items/:id/history/:eventId", app.Auth.RequireAuth(app.updateItemEvent))
	e.DELETE("/items/:id/history/:eventId", app.Auth.RequireAuth(app.deleteItemEvent))
	e.PATCH("/items/:id", app.Auth.RequireAuth(app.updateItem))
	e.DELETE("/items/:id", app.Auth.RequireAuth(app.deleteItem))
	e.POST("/items/bulk-delete", app.Auth.RequireAuth(app.bulkDeleteItems))
	e.PATCH("/items/:id/icon", app.Auth.RequireAuth(app.setItemIcon))
	e.PUT("/items/:id/photo", app.Auth.RequireAuth(app.ItemPhotos.Set))
	e.DELETE("/items/:id/photo", app.Auth.RequireAuth(app.ItemPhotos.Delete))
	e.GET("/items/:id/photo/:size", app.Auth.RequireAuth(app.ItemPhotos.Serve))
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

	// Owner-only: these routes touch data across every account.
	// Merchant categories are read-only; the pattern list lives in
	// server/merchants/seed.go, edited via pull request.
	e.GET("/me/export/bank", app.Auth.RequireAuth(app.Bank.ExportEnableBanking))
	e.GET("/instance/reports", manager(app.Instance.ListReportedTransactions))
	e.DELETE("/instance/reports/:id", manager(app.Instance.DismissReportedTransaction))
	e.GET("/instance/category-suggestions", manager(app.Merchants.GetCorrectionSuggestions))
	e.GET("/instance/places", manager(app.FSQ.ListDatasets))
	e.GET("/instance/fx", manager(app.FX.Status))

	app.FX.Start(ctx)
	if os.Getenv("BANK_SYNC_BACKGROUND") != "off" {
		go app.Bank.RunScheduler(ctx)
	}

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
