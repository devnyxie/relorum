package expenses

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/devnyxie/relorum/fsq"
	"github.com/devnyxie/relorum/goals"
	"github.com/devnyxie/relorum/payments"
	"github.com/google/uuid"
	"github.com/labstack/echo/v5"
)

func TestGetExpensesPage_FiltersByAccountAndNamesTheBank(t *testing.T) {
	db := testDB(t)
	userID := testUser(t, db)
	first := testBankAccount(t, db, userID)
	second := testBankAccount(t, db, userID)
	svc := &Service{DB: db, Goals: &goals.Service{DB: db}, FSQ: fsq.NewService(db, false), Payments: payments.NewService(db)}

	day := time.Now().UTC().AddDate(0, 0, -1)
	seedTransaction(t, db, first, day, 10, "DBIT", "Groceries", "", "")
	seedTransaction(t, db, second, day, 20, "DBIT", "Groceries", "", "")

	rec := httptest.NewRecorder()
	c := echo.New().NewContext(httptest.NewRequest(http.MethodGet, "/bank/expenses?account="+second.String(), nil), rec)
	c.Set("userID", userID)
	if err := svc.GetExpensesPage(c); err != nil {
		t.Fatal(err)
	}
	if rec.Code != 200 {
		t.Fatalf("status %d: %s", rec.Code, rec.Body.String())
	}
	var resp struct {
		Transactions []struct {
			AccountID uuid.UUID `json:"account_id"`
			BankName  string    `json:"bank_name"`
		} `json:"transactions"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &resp); err != nil {
		t.Fatal(err)
	}
	if len(resp.Transactions) != 1 || resp.Transactions[0].AccountID != second {
		t.Fatalf("want only the second account's transaction, got %+v", resp.Transactions)
	}
	if resp.Transactions[0].BankName == "" {
		t.Fatalf("want the bank named on the row")
	}
}

// With EUR and PLN accounts in one list, 30 EUR outranks 100 PLN by
// amount, and an amount filter means the primary currency.
func TestGetExpensesPage_MixedCurrenciesCompareConverted(t *testing.T) {
	db := testDB(t)
	userID := testUser(t, db)
	pln := testBankAccount(t, db, userID)
	eur := testBankAccount(t, db, userID)
	if _, err := db.Exec(`UPDATE accounts SET currency='EUR' WHERE id=$1`, eur); err != nil {
		t.Fatal(err)
	}
	svc := newTestService(db)
	day := time.Now().UTC().AddDate(0, 0, -3)
	seedTransaction(t, db, pln, day, 100, "DBIT", "Groceries", "", "")
	seedTransaction(t, db, eur, day, 30, "DBIT", "Groceries", "", "")
	if _, err := db.Exec(`UPDATE bank_transactions SET currency='EUR' WHERE account_id=$1`, eur); err != nil {
		t.Fatal(err)
	}

	list := func(query string) []string {
		rec := httptest.NewRecorder()
		c := echo.New().NewContext(httptest.NewRequest(http.MethodGet, "/bank/expenses?"+query, nil), rec)
		c.Set("userID", userID)
		if err := svc.GetExpensesPage(c); err != nil || rec.Code != 200 {
			t.Fatalf("status %d: %s (%v)", rec.Code, rec.Body.String(), err)
		}
		var resp struct {
			Transactions []struct {
				Currency string `json:"currency"`
			} `json:"transactions"`
		}
		json.Unmarshal(rec.Body.Bytes(), &resp)
		out := make([]string, len(resp.Transactions))
		for i, tx := range resp.Transactions {
			out[i] = tx.Currency
		}
		return out
	}
	if got := list("sort=amount&dir=desc"); len(got) != 2 || got[0] != "EUR" {
		t.Errorf("by amount = %v, want the 30 EUR (≈128 PLN) above 100 PLN", got)
	}
	if got := list("amount_min=110"); len(got) != 1 || got[0] != "EUR" {
		t.Errorf("amount ≥ 110 = %v, want only the EUR row (in PLN terms)", got)
	}
}
