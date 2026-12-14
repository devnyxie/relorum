package fx

import (
	"database/sql"
	"log"
	"time"

	"github.com/labstack/echo/v5"
)

type sourceStatus struct {
	ID               string     `json:"id"`
	Name             string     `json:"name"`
	Priority         int        `json:"priority"`
	MaxStalenessDays *int       `json:"maxStalenessDays"`
	FirstDate        *string    `json:"firstDate"`
	LastDate         *string    `json:"lastDate"`
	Observations     int        `json:"observations"`
	LastSuccessAt    *time.Time `json:"lastSuccessAt"`
	LastError        *string    `json:"lastError"`
	LastErrorAt      *time.Time `json:"lastErrorAt"`
}

type coverage struct {
	FirstDay   *string `json:"firstDay"`
	LastDay    *string `json:"lastDay"`
	Currencies int     `json:"currencies"`
	// Selectable currencies with no rate for the latest day - each one is an
	// Overview that can't convert.
	MissingSelectable []string `json:"missingSelectable"`
}

// Status - GET /instance/fx, owner only. Each source's freshness and health,
// and what fx_daily covers.
func (s *Service) Status(c *echo.Context) error {
	ctx := c.Request().Context()
	rows, err := s.DB.QueryContext(ctx,
		`SELECT s.id, s.name, s.priority, s.max_staleness_days,
		        to_char(min(o.effective_date), 'YYYY-MM-DD'), to_char(max(o.effective_date), 'YYYY-MM-DD'),
		        count(o.*), s.last_success_at, s.last_error, s.last_error_at
		 FROM fx_sources s LEFT JOIN fx_observations o ON o.source_id = s.id
		 GROUP BY s.id ORDER BY s.priority`,
	)
	if err != nil {
		log.Println("Error loading fx status:", err)
		return c.JSON(500, "internal server error")
	}
	defer rows.Close()
	sources := []sourceStatus{}
	for rows.Next() {
		var st sourceStatus
		var stale sql.NullInt32
		var first, last, lastErr sql.NullString
		var success, errAt sql.NullTime
		if err := rows.Scan(&st.ID, &st.Name, &st.Priority, &stale, &first, &last, &st.Observations, &success, &lastErr, &errAt); err != nil {
			log.Println("Error scanning fx status:", err)
			return c.JSON(500, "internal server error")
		}
		if stale.Valid {
			v := int(stale.Int32)
			st.MaxStalenessDays = &v
		}
		st.FirstDate, st.LastDate, st.LastError = nullString(first), nullString(last), nullString(lastErr)
		st.LastSuccessAt, st.LastErrorAt = nullTime(success), nullTime(errAt)
		sources = append(sources, st)
	}

	var cov coverage
	var firstDay, lastDay sql.NullString
	if err := s.DB.QueryRowContext(ctx,
		`SELECT to_char(min(day), 'YYYY-MM-DD'), to_char(max(day), 'YYYY-MM-DD'), count(DISTINCT currency) FROM fx_daily`,
	).Scan(&firstDay, &lastDay, &cov.Currencies); err != nil {
		log.Println("Error loading fx coverage:", err)
		return c.JSON(500, "internal server error")
	}
	cov.FirstDay, cov.LastDay = nullString(firstDay), nullString(lastDay)
	missing, err := s.DB.QueryContext(ctx,
		`SELECT c.code FROM currencies c
		 WHERE c.selectable AND NOT EXISTS (
		   SELECT 1 FROM fx_daily d WHERE d.currency = c.code AND d.day = (SELECT max(day) FROM fx_daily))
		 ORDER BY c.code`,
	)
	if err != nil {
		log.Println("Error loading fx gaps:", err)
		return c.JSON(500, "internal server error")
	}
	defer missing.Close()
	cov.MissingSelectable = []string{}
	for missing.Next() {
		var code string
		if err := missing.Scan(&code); err != nil {
			return c.JSON(500, "internal server error")
		}
		cov.MissingSelectable = append(cov.MissingSelectable, code)
	}
	return c.JSON(200, map[string]any{"sources": sources, "coverage": cov})
}

func nullString(v sql.NullString) *string {
	if !v.Valid {
		return nil
	}
	return &v.String
}

func nullTime(v sql.NullTime) *time.Time {
	if !v.Valid {
		return nil
	}
	return &v.Time
}
