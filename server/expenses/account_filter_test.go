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
