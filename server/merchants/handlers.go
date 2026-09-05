package merchants

import (
	"database/sql"
	"log"
	"strings"
	"time"

	"github.com/labstack/echo/v5"
)

// Service exposes the merchants package's DB-backed HTTP handlers.
// Categorize/LoadMerchantPatterns/Fingerprint/Uncategorized/
// StripStreetSuffix/AllowedEditCategories (patterns.go) are plain package
// functions/vars with no DB dependency, so callers that only need those
// don't need a Service at all.
type Service struct {
	DB *sql.DB
}

func NewService(db *sql.DB) *Service {
	return &Service{DB: db}
}

// Merchant categorization patterns are defined in seed.go - a plain Go
// slice edited via pull request, not a live-writable database table (see
// that file for why). These endpoints are read-only, purely informational:
// what's currently live, and what repeated corrections suggest adding next.

type merchantCategoryResponse struct {
	Pattern     string  `json:"pattern"`
	Category    string  `json:"category"`
	CleanName   *string `json:"clean_name"`
	Priority    int     `json:"priority"`
	CreditDebit *string `json:"credit_debit"`
}

// GET /admin/merchant-categories - wrapped in requireAuth + requireAdmin.
// Same order as LoadMerchantPatterns (patterns.go) - priority DESC, then
// longest pattern first - so row order in the UI communicates real match
// precedence.
func (svc *Service) ListMerchantCategories(c *echo.Context) error {
	patterns := LoadMerchantPatterns()
	categories := make([]merchantCategoryResponse, len(patterns))
	for i, p := range patterns {
		m := merchantCategoryResponse{Pattern: p.Pattern, Category: p.Category, Priority: p.Priority}
		if p.CleanName.Valid {
			m.CleanName = &p.CleanName.String
		}
		if p.CreditDebit.Valid {
			m.CreditDebit = &p.CreditDebit.String
		}
		categories[i] = m
	}
	return c.JSON(200, categories)
}

type correctionSuggestion struct {
	CounterpartyName  string    `json:"counterparty_name"`
	Category          string    `json:"category"`
	Count             int       `json:"count"`
	LastSeen          time.Time `json:"last_seen"`
	SampleDescription *string   `json:"sample_description"`
	SuggestedPattern  string    `json:"suggested_pattern"`
}

// GET /admin/merchant-categories/suggestions - wrapped in requireAuth +
// requireAdmin. Groups category_corrections (written by updateTransaction
// in server/expenses, never read back otherwise) across every user, and
// drops any group already covered by an existing pattern - checked by
// running the real Categorize() against the counterparty rather than
// reinventing "is this handled" logic. Purely informational: a signal for
// what's worth adding to seed.go in the next PR, not something this
// endpoint (or anything else) acts on automatically. Known limitation:
// category_corrections has no credit_debit column, so a direction-scoped
// pattern won't be detected as covering a correction here.
func (svc *Service) GetCorrectionSuggestions(c *echo.Context) error {
	patterns := LoadMerchantPatterns()

	rows, err := svc.DB.Query(
		`SELECT counterparty_name, category, COUNT(*), MAX(created_at),
		        (array_agg(description ORDER BY created_at DESC))[1]
		 FROM category_corrections
		 GROUP BY counterparty_name, category
		 ORDER BY COUNT(*) DESC, MAX(created_at) DESC`,
	)
	if err != nil {
		log.Println("Error querying category corrections:", err)
		return c.JSON(500, "internal server error")
	}
	defer rows.Close()

	suggestions := []correctionSuggestion{}
	for rows.Next() {
		var s correctionSuggestion
		var sampleDescription sql.NullString
		if err := rows.Scan(&s.CounterpartyName, &s.Category, &s.Count, &s.LastSeen, &sampleDescription); err != nil {
			log.Println("Error scanning correction suggestion:", err)
			continue
		}
		if existingCategory, _, _ := Categorize(patterns, s.CounterpartyName, "", ""); existingCategory == s.Category {
			continue
		}
		if sampleDescription.Valid {
			s.SampleDescription = &sampleDescription.String
		}
		s.SuggestedPattern = strings.ToUpper(strings.TrimSpace(s.CounterpartyName))
		suggestions = append(suggestions, s)
	}
	return c.JSON(200, suggestions)
}
