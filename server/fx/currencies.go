package fx

import (
	"context"
	"database/sql"
	"regexp"
)

// Execer is a *sql.DB or a *sql.Tx.
type Execer interface {
	ExecContext(ctx context.Context, query string, args ...any) (sql.Result, error)
}

var codePattern = regexp.MustCompile(`^[A-Z]{3}$`)

// RegisterCurrencies makes sure every code a bank reports exists before
// rows referencing it are written. A code outside the ISO seed (newly
// issued, or a bank's own) is added with its code as name and 2 minor
// units; it converts once a source quotes it. Malformed codes are left for
// the insert to reject.
func RegisterCurrencies(ctx context.Context, db Execer, codes ...string) error {
	var valid []string
	seen := map[string]bool{}
	for _, c := range codes {
		if codePattern.MatchString(c) && !seen[c] {
			seen[c] = true
			valid = append(valid, c)
		}
	}
	if len(valid) == 0 {
		return nil
	}
	_, err := db.ExecContext(ctx,
		`INSERT INTO currencies (code, name, minor_units)
		 SELECT c, c, 2 FROM unnest($1::text[]) AS c
		 ON CONFLICT (code) DO NOTHING`,
		valid,
	)
	return err
}

// Selectable reports whether code is a currency people can pick: one every
// rate source covers fully (currencies.selectable).
func Selectable(db *sql.DB, code string) (bool, error) {
	var ok bool
	err := db.QueryRow(`SELECT EXISTS(SELECT 1 FROM currencies WHERE code = $1 AND selectable)`, code).Scan(&ok)
	return ok, err
}
