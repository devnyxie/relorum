package scope

import (
	"database/sql"
	"errors"
	"fmt"
	"os"
	"testing"

	"github.com/google/uuid"
	_ "github.com/jackc/pgx/v5/stdlib"
	"github.com/joho/godotenv"
)

func testDB(t *testing.T) *sql.DB {
	t.Helper()
	_ = godotenv.Load("../.env")
	user, pass, host, port, name := os.Getenv("POSTGRES_USER"), os.Getenv("POSTGRES_PASSWORD"), os.Getenv("POSTGRES_HOST"), os.Getenv("POSTGRES_PORT"), os.Getenv("POSTGRES_DB")
	if user == "" || pass == "" || host == "" || port == "" || name == "" {
		t.Skip("Postgres connection env vars not set (see server/.env)")
	}
	db, err := sql.Open("pgx", fmt.Sprintf("postgres://%s:%s@%s:%s/%s?sslmode=disable", user, pass, host, port, name))
	if err != nil {
		t.Fatal(err)
	}
	if err := db.Ping(); err != nil {
		t.Skipf("Postgres not reachable: %v", err)
	}
	t.Cleanup(func() { db.Close() })
	return db
}

func testUser(t *testing.T, db *sql.DB) uuid.UUID {
	t.Helper()
	id := uuid.New()
	if _, err := db.Exec(
		`INSERT INTO users (id, username, email, first_name, last_name, primary_currency) VALUES ($1,$2,$3,'Scope','Test','PLN')`,
		id, "scope-test-"+id.String(), "scope-test-"+id.String()+"@example.invalid",
	); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { db.Exec(`DELETE FROM users WHERE id=$1`, id) })
	return id
}

// testBank creates one connection holding an account per currency.
func testBank(t *testing.T, db *sql.DB, userID uuid.UUID, currencies ...string) uuid.UUID {
	t.Helper()
	connID := uuid.New()
	if _, err := db.Exec(
		`INSERT INTO bank_connections (id, user_id, aspsp_name, aspsp_country, session_id, created_at) VALUES ($1,$2,'Test','PL',$3,now())`,
		connID, userID, uuid.New().String(),
	); err != nil {
		t.Fatal(err)
	}
	for _, c := range currencies {
		if _, err := db.Exec(
			`INSERT INTO accounts (kind, color, id, connection_id, user_id, account_uid, currency, created_at) VALUES ('bank', 'blue', $1,$2,$3,$4,$5,now())`,
			uuid.New(), connID, userID, uuid.New().String(), c,
		); err != nil {
			t.Fatal(err)
		}
	}
	return connID
}

func TestScopes(t *testing.T) {
	db := testDB(t)
	userID := testUser(t, db)
	eurBank := testBank(t, db, userID, "EUR")
	mixedBank := testBank(t, db, userID, "PLN", "USD")

	all, err := All(db, userID)
	if err != nil {
		t.Fatal(err)
	}
	if all.Currency != "PLN" || len(all.Accounts) != 3 || !all.Converted() {
		t.Errorf("All = %+v, want 3 accounts in PLN, converted", all)
	}

	eur, err := Bank(db, userID, eurBank)
	if err != nil {
		t.Fatal(err)
	}
	if eur.Currency != "EUR" || len(eur.Accounts) != 1 || eur.Converted() {
		t.Errorf("EUR bank = %+v, want its one account, native EUR", eur)
	}

	mixed, err := Bank(db, userID, mixedBank)
	if err != nil {
		t.Fatal(err)
	}
	if mixed.Currency != "PLN" || len(mixed.Accounts) != 2 || !mixed.Converted() {
		t.Errorf("mixed bank = %+v, want both accounts converted to the display PLN", mixed)
	}
	if got := mixed.Currencies(); len(got) != 2 {
		t.Errorf("mixed bank currencies = %v, want PLN and USD", got)
	}

	stranger := testUser(t, db)
	if _, err := Bank(db, stranger, eurBank); !errors.Is(err, ErrNotFound) {
		t.Errorf("someone else's bank = %v, want ErrNotFound", err)
	}
}
