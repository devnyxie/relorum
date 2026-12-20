package expenses

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/devnyxie/relorum/fsq"
	"github.com/devnyxie/relorum/notes"
	"github.com/devnyxie/relorum/payments"
	"github.com/devnyxie/relorum/wishes"
	"github.com/google/uuid"
	"github.com/labstack/echo/v5"
)

func TestGetExpensesPage_SearchFindsNotes(t *testing.T) {
	db := testDB(t)
	userID := testUser(t, db)
	account := testBankAccount(t, db, userID)
	svc := &Service{DB: db, Wishes: &wishes.Service{DB: db}, FSQ: fsq.NewService(db), Payments: payments.NewService(db)}

	day := time.Now().UTC().AddDate(0, 0, -1)
	seedTransaction(t, db, account, day, 250, "DBIT", "Shopping", "", "")
	seedTransaction(t, db, account, day, 12, "DBIT", "Shopping", "", "")
	var noted uuid.UUID
	if err := db.QueryRow(`SELECT id FROM transactions WHERE account_id=$1 AND amount=250`, account).Scan(&noted); err != nil {
		t.Fatal(err)
	}
	if err := notes.Set(db, userID, noted, "Running shoes + socks"); err != nil {
		t.Fatal(err)
	}

	rec := httptest.NewRecorder()
	c := echo.New().NewContext(httptest.NewRequest(http.MethodGet, "/bank/expenses?q=shoes", nil), rec)
	c.Set("userID", userID)
	if err := svc.GetExpensesPage(c); err != nil {
		t.Fatal(err)
	}
	var resp struct {
		Transactions []struct {
			ID   uuid.UUID `json:"id"`
			Note *string   `json:"note"`
		} `json:"transactions"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &resp); err != nil {
		t.Fatal(err)
	}
	if len(resp.Transactions) != 1 || resp.Transactions[0].ID != noted {
		t.Fatalf("want only the noted transaction, got %+v", resp.Transactions)
	}
	if n := resp.Transactions[0].Note; n == nil || *n != "Running shoes + socks" {
		t.Fatalf("note = %v", n)
	}
}
