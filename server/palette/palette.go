// Package palette is the app's colours: keys into Apple's system palette
// (palette_colors), which tags and accounts reference rather than storing
// a hex value, so each follows light and dark mode.
package palette

import "database/sql"

// Querier is a *sql.DB or a *sql.Tx.
type Querier interface {
	QueryRow(query string, args ...any) *sql.Row
}

// Set is the colours one kind of row may take, and the table of those rows.
type Set struct {
	colors string
	rows   string
}

var (
	Tags = Set{colors: "palette_colors", rows: "tags"}
	// Accounts can't take the colours that already mean something next to
	// them (account_colors leaves out wishes' and negatives').
	Accounts = Set{colors: "account_colors", rows: "accounts"}
)

// Valid reports whether key is a colour of the set.
func (s Set) Valid(q Querier, key string) (bool, error) {
	var ok bool
	err := q.QueryRow(`SELECT EXISTS(SELECT 1 FROM `+s.colors+` WHERE key = $1)`, key).Scan(&ok)
	return ok, err
}

// Next is the colour the user's next row should take: the one they use
// least, earliest in the palette first - so a fresh set comes out distinct,
// and colours repeat evenly once all are taken.
func (s Set) Next(q Querier, userID any) (string, error) {
	var key string
	err := q.QueryRow(
		`SELECT c.key FROM `+s.colors+` c
		 JOIN palette_colors p ON p.key = c.key
		 LEFT JOIN (SELECT color, count(*) AS n FROM `+s.rows+` WHERE user_id = $1 GROUP BY color) u ON u.color = c.key
		 ORDER BY COALESCE(u.n, 0), p.position
		 LIMIT 1`,
		userID,
	).Scan(&key)
	return key, err
}
