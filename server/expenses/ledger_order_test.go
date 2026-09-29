package expenses

// The date sort orders by (booking_date, day_seq, id) and its cursor has to
// carry day_seq too - otherwise a page boundary inside one day skips or
// repeats rows.

import (
	"encoding/json"
	"fmt"
	"math/rand"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/devnyxie/relorum/balance"
	"github.com/devnyxie/relorum/fsq"
	"github.com/devnyxie/relorum/goals"
	"github.com/devnyxie/relorum/payments"
	"github.com/google/uuid"
	"github.com/labstack/echo/v5"
)

func TestGetExpensesPage_DateSortFollowsLedgerOrderAcrossPages(t *testing.T) {
	db := testDB(t)
	userID := testUser(t, db)
	accountID := testBankAccount(t, db, userID)
	svc := &Service{DB: db, Goals: &goals.Service{DB: db}, FSQ: fsq.NewService(db, false), Payments: payments.NewService(db)}

	// 30 debits of 1,00 on one day - more than one page - each closing
	// 1 zł lower than the last. Inserted shuffled, so neither insertion
	// order nor id order matches the ledger order.
	const n = 30
	day := time.Date(2026, 9, 15, 0, 0, 0, 0, time.UTC)
	idByBalance := map[float64]uuid.UUID{}
	for _, i := range rand.Perm(n) {
		id := uuid.New()
		after := float64(1000 - (i + 1))
		idByBalance[after] = id
		if _, err := db.Exec(
			`INSERT INTO bank_transactions
			   (id, account_id, external_id, booking_date, amount, currency, credit_debit, balance_after_amount, created_at)
			 VALUES ($1,$2,$3,$4,1.00,'PLN','DBIT',$5,now())`,
			id, accountID, uuid.New().String(), day.Format("2006-01-02"), after,
		); err != nil {
			t.Fatalf("seeding: %v", err)
		}
	}
	if err := balance.Resequence(db, accountID, []time.Time{day}); err != nil {
		t.Fatal(err)
	}

	var seen []uuid.UUID
	cursor := ""
	for page := 0; page < 5; page++ {
		url := "/bank/expenses?limit=25"
		if cursor != "" {
			url += "&cursor=" + cursor
		}
		e := echo.New()
		rec := httptest.NewRecorder()
		c := e.NewContext(httptest.NewRequest(http.MethodGet, url, nil), rec)
		c.Set("userID", userID)
		if err := svc.GetExpensesPage(c); err != nil {
			t.Fatal(err)
		}
		if rec.Code != 200 {
			t.Fatalf("page %d: status %d: %s", page, rec.Code, rec.Body.String())
		}
		var resp struct {
			Transactions []struct {
				ID uuid.UUID `json:"id"`
			} `json:"transactions"`
			NextCursor *string `json:"next_cursor"`
		}
		if err := json.Unmarshal(rec.Body.Bytes(), &resp); err != nil {
			t.Fatal(err)
		}
		for _, tx := range resp.Transactions {
			seen = append(seen, tx.ID)
		}
		if resp.NextCursor == nil {
			break
		}
		cursor = *resp.NextCursor
	}

	if len(seen) != n {
		t.Fatalf("got %d rows across pages, want %d", len(seen), n)
	}
	// Newest first: the last transaction of the day (lowest balance) leads.
	for i, id := range seen {
		want := idByBalance[float64(1000-(n-i))]
		if id != want {
			t.Fatalf("position %d: got %v, want the row closing at %v", i, id, fmt.Sprint(1000-(n-i)))
		}
	}
}

// The reported bug end to end: same-day salary and Allegro rows, inserted
// Allegro-first, must yield an 11 017,31 balance, and the history must end on it.
func TestComputeExpensesSummary_SameDayOrderDecidesTheBalance(t *testing.T) {
	db := testDB(t)
	userID := testUser(t, db)
	accountID := testBankAccount(t, db, userID)
	svc := &Service{DB: db, Goals: &goals.Service{DB: db}, FSQ: fsq.NewService(db, false), Payments: payments.NewService(db)}

	aug31 := time.Date(2026, 8, 31, 0, 0, 0, 0, time.UTC)
	sep28 := time.Date(2026, 9, 28, 0, 0, 0, 0, time.UTC)
	seedTransactionWithBalance(t, db, accountID, aug31, 53.10, "DBIT", "Groceries", 10889.13)
	seedTransactionWithBalance(t, db, accountID, sep28, 88.78, "DBIT", "Shopping", 11017.31)
	seedTransactionWithBalance(t, db, accountID, sep28, 8875.87, "CRDT", "Income", 11106.09)
	if err := balance.Resequence(db, accountID, []time.Time{aug31, sep28}); err != nil {
		t.Fatal(err)
	}

	summary, err := svc.computeExpensesSummary(userID, time.Date(2026, 9, 29, 12, 0, 0, 0, time.UTC))
	if err != nil {
		t.Fatal(err)
	}
	if got := summary.CurrentBalance; got < 11017.30 || got > 11017.32 {
		t.Fatalf("CurrentBalance = %.2f, want 11017.31", got)
	}
	last := summary.BalanceHistory[len(summary.BalanceHistory)-1]
	if last.Balance != "11017.31" {
		t.Fatalf("history's last point = %s, want 11017.31 (must equal the headline)", last.Balance)
	}
}
