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
// StripStreetSuffix/AllowedEditCategories (patterns.go) have no DB
// dependency, so callers that only need those don't need a Service.
type Service struct {
	DB *sql.DB
}

func NewService(db *sql.DB) *Service {
	return &Service{DB: db}
}

// These endpoints are read-only, purely informational: what's currently
// live (seed.go), and what repeated corrections suggest adding next.

type merchantCategoryResponse struct {
	Pattern     string  `json:"pattern"`
	Category    string  `json:"category"`
	CleanName   *string `json:"clean_name"`
	Priority    int     `json:"priority"`
	CreditDebit *string `json:"credit_debit"`
}

// ListMerchantCategories - GET /admin/merchant-categories - wrapped in
// requireAuth + requireAdmin. Same order as LoadMerchantPatterns
// (priority DESC, then longest pattern first) so row order communicates
// real match precedence.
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
// requireAdmin. Groups category_corrections across every user and drops
// any group already covered by an existing pattern (checked by running
// the real Categorize()). Purely informational, for the next seed.go PR -
// nothing here acts on it automatically.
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
