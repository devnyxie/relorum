// Package wishes is the wishlist: things a user wants. A wish is wanted
// while nothing is set aside for it, saving once money is (contributions on
// accounts, an optional monthly auto-save - money.go, schedule.go), and
// decided once bought or let go (outcome.go). The stage is always derived
// from those rows. Progress is never a cached total, and the price is a
// dated log, so a wish shows how its price moved while the user waited.
package wishes

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"log"
	"strings"
	"time"

	"github.com/devnyxie/relorum/auth"
	"github.com/devnyxie/relorum/fx"
	"github.com/devnyxie/relorum/iconkey"
	"github.com/devnyxie/relorum/images"
	"github.com/devnyxie/relorum/moneyfmt"
	"github.com/devnyxie/relorum/photos"
	"github.com/devnyxie/relorum/user"
	"github.com/google/uuid"
	"github.com/labstack/echo/v5"
)

type Service struct {
	DB     *sql.DB
	FX     *fx.Service
	Photos photos.Handlers
}

func NewService(db *sql.DB, fxSvc *fx.Service) *Service {
	s := &Service{DB: db, FX: fxSvc}
	s.Photos = photos.Handlers{DB: db, Table: photos.Wishes, Respond: s.respond}
	return s
}

const maxNotesLength = 1000

// contribution is one ledger entry: money set aside on (or taken back from)
// an account, in that account's currency.
type contribution struct {
	ID         uuid.UUID `json:"id"`
	AccountID  uuid.UUID `json:"accountId"`
	Amount     string    `json:"amount"`
	OccurredAt string    `json:"occurredAt"`
	Source     string    `json:"source"`
}

// holding is what one account holds for the wish: Amount in the account's
// currency, InWishCurrency at today's rate (nil when no rate covers it).
type holding struct {
	AccountID      uuid.UUID `json:"accountId"`
	Amount         string    `json:"amount"`
	InWishCurrency *string   `json:"inWishCurrency"`
}

type schedule struct {
	AccountID uuid.UUID `json:"accountId"`
	// Amount, in the account's currency, is a concrete number whenever
	// there's one to show - for "auto" it's the live suggested pace, so the
	// frontend never duplicates that formula. Omitted when "auto" has
	// nothing to derive it from yet (no price/date).
	Amount     *string `json:"amount,omitempty"`
	Mode       string  `json:"mode"`
	DayOfMonth int     `json:"dayOfMonth"`
	Active     bool    `json:"active"`
}

type nextContribution struct {
	Date      string    `json:"date"`
	AccountID uuid.UUID `json:"accountId"`
	Amount    string    `json:"amount"`
}

type price struct {
	Amount     string `json:"amount"`
	RecordedOn string `json:"recordedOn"`
}

// purchase is the transaction a bought wish was paid with, read live: what
// it cost is this, not the last price noted. PrimaryRate converts Amount to
// the primary currency at the payment day's rate, nil when unrated.
type purchase struct {
	ID       uuid.UUID `json:"id"`
	Name     string    `json:"name"`
	Amount   string    `json:"amount"`
	Currency string    `json:"currency"`
	Date     string    `json:"date"`

	PrimaryRate *float64 `json:"primaryRate"`
}

type outcome struct {
	Kind      string    `json:"kind"`
	DecidedOn string    `json:"decidedOn"`
	Purchase  *purchase `json:"purchase,omitempty"`
}

type wishResponse struct {
	ID uuid.UUID `json:"id"`
	// Name is omitted while only a photo says what it is.
	Name         *string      `json:"name,omitempty"`
	Notes        *string      `json:"notes,omitempty"`
	URL          *string      `json:"url,omitempty"`
	Position     int          `json:"position"`
	IconKey      *string      `json:"iconKey,omitempty"`
	CustomIconID *uuid.UUID   `json:"customIconId,omitempty"`
	Photo        *photos.Meta `json:"photo,omitempty"`
	DecideAfter  *string      `json:"decideAfter,omitempty"`
	CreatedAt    string       `json:"createdAt"`
	// Prices, progress and pace are in Currency; PrimaryRate converts them
	// to the primary currency at today's rate, nil when unrated. Prices are
	// oldest first: the last is the current one.
	Currency             string            `json:"currency"`
	PrimaryRate          *float64          `json:"primaryRate"`
	Prices               []price           `json:"prices"`
	TargetDate           *string           `json:"targetDate,omitempty"`
	Progress             string            `json:"progress"`
	SuggestedMonthlyPace *string           `json:"suggestedMonthlyPace,omitempty"`
	Schedule             *schedule         `json:"schedule,omitempty"`
	NextContribution     *nextContribution `json:"nextContribution,omitempty"`
	// Largest first.
	Holdings      []holding      `json:"holdings"`
	Contributions []contribution `json:"contributions"`
	Outcome       *outcome       `json:"outcome,omitempty"`
}

type wishRow struct {
	resp            wishResponse
	price           sql.NullFloat64
	targetDate      sql.NullTime
	scheduleAccount uuid.NullUUID
	scheduleCurr    sql.NullString
	scheduleAmount  sql.NullFloat64
	scheduleMode    sql.NullString
	scheduleDay     sql.NullInt64
	scheduleActive  sql.NullBool
	lastFiredMonth  sql.NullTime
}

func optString(v sql.NullString) *string {
	if !v.Valid {
		return nil
	}
	return &v.String
}

func optUUID(v uuid.NullUUID) *uuid.UUID {
	if !v.Valid {
		return nil
	}
	return &v.UUID
}

func optDate(v sql.NullTime) *string {
	if !v.Valid {
		return nil
	}
	d := v.Time.Format(time.DateOnly)
	return &d
}

func (s *Service) fetchRows(ctx context.Context, userID uuid.UUID, only uuid.NullUUID) ([]wishRow, error) {
	rows, err := s.DB.QueryContext(ctx,
		`SELECT w.id, w.name, w.notes, w.url, w.position, w.icon_key, w.custom_icon_id, w.decide_after, w.created_at,
		        w.currency, w.target_date, p.amount,
		        ws.account_id, a.currency, ws.amount, ws.mode, ws.day_of_month, ws.active, ws.last_fired_month,
		        o.kind, COALESCE(t.booking_date, o.decided_on),
		        t.id, COALESCE(t.clean_merchant_name, t.counterparty_name, t.description, ''), t.amount, t.currency, t.booking_date,
		        fx_rate(t.currency, u.primary_currency, t.booking_date)::float8,
		        `+photos.Columns+`
		 FROM wishes w
		 JOIN users u ON u.id = w.user_id
		 LEFT JOIN wish_price_now p ON p.wish_id = w.id
		 LEFT JOIN wish_schedules ws ON ws.wish_id = w.id
		 LEFT JOIN accounts a ON a.id = ws.account_id
		 LEFT JOIN wish_outcomes o ON o.wish_id = w.id
		 LEFT JOIN transactions t ON t.id = o.transaction_id
		 LEFT JOIN wish_photos ph ON ph.wish_id = w.id
		 WHERE w.user_id = $1 AND ($2::uuid IS NULL OR w.id = $2)
		 ORDER BY w.position`,
		userID, only,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []wishRow
	for rows.Next() {
		var r wishRow
		w := &r.resp
		var name, notes, url, iconKey, kind, txName, txCurrency sql.NullString
		var customIconID, txID uuid.NullUUID
		var decideAfter, decidedOn, txDate sql.NullTime
		var txAmount, txRate sql.NullFloat64
		var createdAt time.Time
		var photo photos.Row
		if err := rows.Scan(append([]any{&w.ID, &name, &notes, &url, &w.Position, &iconKey, &customIconID, &decideAfter, &createdAt,
			&w.Currency, &r.targetDate, &r.price,
			&r.scheduleAccount, &r.scheduleCurr, &r.scheduleAmount, &r.scheduleMode, &r.scheduleDay, &r.scheduleActive, &r.lastFiredMonth,
			&kind, &decidedOn,
			&txID, &txName, &txAmount, &txCurrency, &txDate, &txRate}, photo.Dest()...)...); err != nil {
			return nil, err
		}
		w.Name = optString(name)
		w.Notes, w.URL, w.IconKey, w.CustomIconID = optString(notes), optString(url), optString(iconKey), optUUID(customIconID)
		w.DecideAfter, w.TargetDate = optDate(decideAfter), optDate(r.targetDate)
		w.CreatedAt = createdAt.Format(time.DateOnly)
		w.Prices, w.Contributions = []price{}, []contribution{}
		w.Photo = photo.Meta()
		if kind.Valid {
			w.Outcome = &outcome{Kind: kind.String, DecidedOn: decidedOn.Time.Format(time.DateOnly)}
			if txID.Valid {
				w.Outcome.Purchase = &purchase{
					ID: txID.UUID, Name: txName.String, Amount: moneyfmt.FormatAmount(txAmount.Float64),
					Currency: txCurrency.String, Date: txDate.Time.Format(time.DateOnly),
				}
				if txRate.Valid {
					w.Outcome.Purchase.PrimaryRate = &txRate.Float64
				}
			}
		}
		out = append(out, r)
	}
	return out, rows.Err()
}

// attachLogs fills in each wish's prices and contributions, oldest first.
func (s *Service) attachLogs(ctx context.Context, userID uuid.UUID, rows []wishRow) error {
	index := map[uuid.UUID]*wishResponse{}
	for i := range rows {
		index[rows[i].resp.ID] = &rows[i].resp
	}
	prices, err := s.DB.QueryContext(ctx,
		`SELECT p.wish_id, p.amount, p.recorded_on FROM wish_prices p JOIN wishes w ON w.id = p.wish_id
		 WHERE w.user_id = $1 ORDER BY p.recorded_on`, userID)
	if err != nil {
		return err
	}
	defer prices.Close()
	for prices.Next() {
		var id uuid.UUID
		var amount float64
		var on time.Time
		if err := prices.Scan(&id, &amount, &on); err != nil {
			return err
		}
		if w := index[id]; w != nil {
			w.Prices = append(w.Prices, price{Amount: moneyfmt.FormatAmount(amount), RecordedOn: on.Format(time.DateOnly)})
		}
	}
	if err := prices.Err(); err != nil {
		return err
	}

	contributions, err := s.DB.QueryContext(ctx,
		`SELECT c.wish_id, c.id, c.account_id, c.amount, c.occurred_at, c.source
		 FROM wish_contributions c JOIN wishes w ON w.id = c.wish_id
		 WHERE w.user_id = $1 ORDER BY c.occurred_at, c.created_at`, userID)
	if err != nil {
		return err
	}
	defer contributions.Close()
	for contributions.Next() {
		var id uuid.UUID
		var c contribution
		var at time.Time
		if err := contributions.Scan(&id, &c.ID, &c.AccountID, &c.Amount, &at, &c.Source); err != nil {
			return err
		}
		c.OccurredAt = at.Format(time.DateOnly)
		if w := index[id]; w != nil {
			w.Contributions = append(w.Contributions, c)
		}
	}
	return contributions.Err()
}

func (s *Service) load(ctx context.Context, userID uuid.UUID, only uuid.NullUUID) ([]wishResponse, error) {
	if err := s.materializeDueSchedules(ctx, userID); err != nil {
		return nil, err
	}
	rows, err := s.fetchRows(ctx, userID, only)
	if err != nil {
		return nil, err
	}
	if err := s.attachLogs(ctx, userID, rows); err != nil {
		return nil, err
	}
	sn, err := s.snapshot(ctx, userID)
	if err != nil {
		return nil, err
	}

	now := time.Now().In(user.Location(s.DB, userID))
	out := make([]wishResponse, 0, len(rows))
	for _, r := range rows {
		w := r.resp
		open := w.Outcome == nil
		p := sn.progress(w.ID)
		w.Progress = moneyfmt.FormatAmount(p)
		w.Holdings = sn.holdings(w.ID)
		if rate, ok := sn.rates.Rate(w.Currency, sn.primary, sn.today); ok {
			w.PrimaryRate = &rate
		}
		if pace := suggestedMonthlyPace(r.price, r.targetDate, p, now); pace != nil && open {
			v := moneyfmt.FormatAmount(*pace)
			w.SuggestedMonthlyPace = &v
		}
		if r.scheduleDay.Valid {
			amount, ok := sn.scheduleAmount(w.ID, r.scheduleCurr.String, r.scheduleMode.String, r.scheduleAmount, r.price, r.targetDate, now)
			w.Schedule = &schedule{
				AccountID:  r.scheduleAccount.UUID,
				Mode:       r.scheduleMode.String,
				DayOfMonth: int(r.scheduleDay.Int64),
				Active:     r.scheduleActive.Bool,
			}
			if ok {
				v := moneyfmt.FormatAmount(amount)
				w.Schedule.Amount = &v
			}
			if ok && r.scheduleActive.Bool && open {
				w.NextContribution = &nextContribution{
					Date:      nextScheduledDate(int(r.scheduleDay.Int64), r.lastFiredMonth, now).Format(time.DateOnly),
					AccountID: r.scheduleAccount.UUID,
					Amount:    moneyfmt.FormatAmount(amount),
				}
			}
		}
		out = append(out, w)
	}
	return out, nil
}

// respond answers a mutation with the one wish it affected.
func (s *Service) respond(c *echo.Context, userID, wishID uuid.UUID) error {
	list, err := s.load(c.Request().Context(), userID, uuid.NullUUID{UUID: wishID, Valid: true})
	if err != nil {
		log.Println("Error reloading wish:", err)
		return c.JSON(500, "internal server error")
	}
	if len(list) == 0 {
		return c.JSON(404, errNotFound.Error())
	}
	return c.JSON(200, list[0])
}

// GetWishes - GET /users/me/wishes - wrapped in requireAuth.
func (s *Service) GetWishes(c *echo.Context) error {
	list, err := s.load(c.Request().Context(), auth.UserIDFromContext(c), uuid.NullUUID{})
	if err != nil {
		log.Println("Error loading wishes:", err)
		return c.JSON(500, "internal server error")
	}
	return c.JSON(200, list)
}

type wishFields struct {
	// Name can be left out only for a wish with a photo, or one that
	// already has no name.
	Name         *string `json:"name"`
	Notes        *string `json:"notes"`
	URL          *string `json:"url"`
	IconKey      *string `json:"iconKey"`
	CustomIconID *string `json:"customIconId"`
	DecideAfter  *string `json:"decideAfter"`
	// TargetDate is when the user wants to have saved its price by: it
	// sets the suggested monthly pace. Needs a price.
	TargetDate *string `json:"targetDate"`
	// Currency is the wish's own: prices and progress are in it. Required
	// on create; on update, omitted keeps it, a new one converts its prices
	// at today's rate.
	Currency *string `json:"currency"`
}

// columns are wishFields validated, ready for their nullable columns.
type columns struct {
	name, notes, url        any
	decideAfter, targetDate any
	iconKey, customIconID   any
}

func trimmedOrNil(v *string) any {
	if v == nil || strings.TrimSpace(*v) == "" {
		return nil
	}
	return strings.TrimSpace(*v)
}

// normalizeURL keeps links to the web: a pasted "example.com/x" gets https.
func normalizeURL(raw any) (any, bool) {
	if raw == nil {
		return nil, true
	}
	u := raw.(string)
	if strings.ContainsAny(u, " \t\n") {
		return nil, false
	}
	lower := strings.ToLower(u)
	if !strings.HasPrefix(lower, "http://") && !strings.HasPrefix(lower, "https://") {
		if strings.Contains(u, "://") {
			return nil, false
		}
		u = "https://" + u
	}
	return u, true
}

func parseDate(raw any) (any, bool) {
	if raw == nil {
		return nil, true
	}
	t, err := time.Parse(time.DateOnly, raw.(string))
	return t, err == nil
}

// allowed is what a particular wish may keep that a new one couldn't have.
type allowed struct {
	nameless   bool
	targetDate sql.NullTime
}

// validate checks what create and update share. problem is a 400's
// message; empty when the fields are fine.
func (s *Service) validate(userID uuid.UUID, req wishFields, today time.Time, may allowed) (columns, string, error) {
	col := columns{name: trimmedOrNil(req.Name)}
	if col.name == nil && !may.nameless {
		return col, "name is required", nil
	}
	col.notes = trimmedOrNil(req.Notes)
	if col.notes != nil && len([]rune(col.notes.(string))) > maxNotesLength {
		return col, "notes are too long", nil
	}
	var ok bool
	if col.url, ok = normalizeURL(trimmedOrNil(req.URL)); !ok {
		return col, "link must be a web address", nil
	}
	if col.decideAfter, ok = parseDate(trimmedOrNil(req.DecideAfter)); !ok {
		return col, "invalid wait-until date", nil
	}
	if col.targetDate, ok = parseDate(trimmedOrNil(req.TargetDate)); !ok {
		return col, "invalid target date", nil
	}
	// A date already past stays editable on a wish that has it.
	if d, set := col.targetDate.(time.Time); set && d.Before(today) && !(may.targetDate.Valid && may.targetDate.Time.Equal(d)) {
		return col, "target date can't be in the past", nil
	}
	var err error
	col.iconKey, col.customIconID, err = iconkey.Resolve(s.DB, userID, req.IconKey, req.CustomIconID)
	switch {
	case errors.Is(err, iconkey.ErrConflict), errors.Is(err, iconkey.ErrInvalid), errors.Is(err, iconkey.ErrCustomNotFound):
		return col, err.Error(), nil
	case err != nil:
		return col, "", err
	}
	return col, "", nil
}

func (s *Service) currencyProblem(code string) (string, error) {
	ok, err := fx.Selectable(s.DB, code)
	if err != nil || ok {
		return "", err
	}
	return "unsupported currency", nil
}

func recordPrice(q querier, wishID uuid.UUID, amount float64, today time.Time) error {
	_, err := q.Exec(
		`INSERT INTO wish_prices (wish_id, recorded_on, amount) VALUES ($1,$2,$3)
		 ON CONFLICT (wish_id, recorded_on) DO UPDATE SET amount = EXCLUDED.amount`,
		wishID, today, amount,
	)
	return err
}

type querier interface {
	Exec(query string, args ...any) (sql.Result, error)
	QueryRow(query string, args ...any) *sql.Row
}

type createRequest struct {
	wishFields
	Price *float64 `json:"price"`
	// Top ranks it above every other wish, instead of below.
	Top bool `json:"top"`
}

// readCreate takes the wish as JSON, or, with a photo, as a form: the photo
// under "file", the same JSON under "wish". Its errors are meant for the user.
func readCreate(c *echo.Context) (req createRequest, photo *images.Photo, err error) {
	if !strings.HasPrefix(c.Request().Header.Get("Content-Type"), "multipart/form-data") {
		if c.Bind(&req) != nil {
			return req, nil, errBadRequest
		}
		return req, nil, nil
	}
	p, err := photos.FromUpload(c)
	if err != nil {
		return req, nil, err
	}
	if json.Unmarshal([]byte(c.FormValue("wish")), &req) != nil {
		return req, nil, errBadRequest
	}
	return req, &p, nil
}

func badRequest(c *echo.Context, problem string, err error) error {
	if err != nil {
		log.Println("Error validating wish:", err)
		return c.JSON(500, "internal server error")
	}
	return c.JSON(400, problem)
}

// CreateWish - POST /users/me/wishes - wrapped in requireAuth.
func (s *Service) CreateWish(c *echo.Context) error {
	userID := auth.UserIDFromContext(c)
	req, photo, err := readCreate(c)
	if err != nil {
		return c.JSON(400, err.Error())
	}
	today := user.Today(s.DB, userID)
	col, problem, err := s.validate(userID, req.wishFields, today, allowed{nameless: photo != nil})
	if problem == "" && err == nil {
		switch {
		case req.Currency == nil:
			problem = "currency is required"
		case req.Price != nil && *req.Price <= 0:
			problem = "price must be positive"
		case col.targetDate != nil && req.Price == nil:
			problem = "a target date needs a price"
		default:
			problem, err = s.currencyProblem(*req.Currency)
		}
	}
	if problem != "" || err != nil {
		return badRequest(c, problem, err)
	}

	tx, err := s.DB.BeginTx(c.Request().Context(), nil)
	if err != nil {
		log.Println("Error starting transaction:", err)
		return c.JSON(500, "internal server error")
	}
	defer tx.Rollback()
	if err := lockOrder(tx, userID); err != nil {
		log.Println("Error locking wish order:", err)
		return c.JSON(500, "internal server error")
	}
	position, err := endPosition(tx, userID, req.Top)
	if err != nil {
		log.Println("Error placing wish:", err)
		return c.JSON(500, "internal server error")
	}
	var id uuid.UUID
	if err := tx.QueryRow(
		`INSERT INTO wishes (user_id, name, notes, url, position, icon_key, custom_icon_id, decide_after, target_date, currency)
		 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
		userID, col.name, col.notes, col.url, position, col.iconKey, col.customIconID, col.decideAfter, col.targetDate, *req.Currency,
	).Scan(&id); err != nil {
		log.Println("Error creating wish:", err)
		return c.JSON(500, "internal server error")
	}
	if req.Price != nil {
		if err := recordPrice(tx, id, *req.Price, today); err != nil {
			log.Println("Error recording wish price:", err)
			return c.JSON(500, "internal server error")
		}
	}
	if photo != nil {
		if err := photos.Wishes.Store(tx, userID, id, *photo); err != nil {
			log.Println("Error storing wish photo:", err)
			return c.JSON(500, "internal server error")
		}
	}
	if err := tx.Commit(); err != nil {
		log.Println("Error committing wish:", err)
		return c.JSON(500, "internal server error")
	}
	return s.respond(c, userID, id)
}

// UpdateWish - PATCH /users/me/wishes/:id - wrapped in requireAuth. A full
// replace of the wish's own fields; its price, money and outcome have their
// own endpoints. Losing the target date first settles an automatic
// auto-save, which needs it.
func (s *Service) UpdateWish(c *echo.Context) error {
	userID := auth.UserIDFromContext(c)
	wishID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(400, "invalid wish id")
	}
	var req wishFields
	if err := c.Bind(&req); err != nil {
		return c.JSON(400, "invalid request body")
	}
	var may allowed
	var currency string
	var priced bool
	if err := s.DB.QueryRow(
		`SELECT w.name IS NULL, w.target_date, w.currency, EXISTS(SELECT 1 FROM wish_prices p WHERE p.wish_id = w.id)
		 FROM wishes w WHERE w.id=$1 AND w.user_id=$2`, wishID, userID,
	).Scan(&may.nameless, &may.targetDate, &currency, &priced); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return c.JSON(404, errNotFound.Error())
		}
		log.Println("Error loading wish:", err)
		return c.JSON(500, "internal server error")
	}
	today := user.Today(s.DB, userID)
	col, problem, err := s.validate(userID, req, today, may)
	if problem == "" && err == nil {
		switch {
		case col.targetDate != nil && !priced:
			problem = "a target date needs a price"
		case req.Currency != nil && *req.Currency != currency:
			problem, err = s.currencyProblem(*req.Currency)
		}
	}
	if problem != "" || err != nil {
		return badRequest(c, problem, err)
	}

	ctx := c.Request().Context()
	tx, err := s.DB.BeginTx(ctx, nil)
	if err != nil {
		log.Println("Error starting transaction:", err)
		return c.JSON(500, "internal server error")
	}
	defer tx.Rollback()
	if col.targetDate == nil {
		if err := s.settleAutoSchedule(ctx, tx, userID, wishID); err != nil {
			log.Println("Error settling auto-save:", err)
			return c.JSON(500, "internal server error")
		}
	}
	if req.Currency != nil && *req.Currency != currency {
		if err := s.convertPrices(ctx, tx, wishID, currency, *req.Currency, today); err != nil {
			if errors.Is(err, errUnrated) {
				return c.JSON(400, err.Error())
			}
			log.Println("Error converting wish prices:", err)
			return c.JSON(500, "internal server error")
		}
		currency = *req.Currency
	}
	if _, err := tx.Exec(
		`UPDATE wishes SET name=$1, notes=$2, url=$3, icon_key=$4, custom_icon_id=$5, decide_after=$6, target_date=$7, currency=$8
		 WHERE id=$9 AND user_id=$10`,
		col.name, col.notes, col.url, col.iconKey, col.customIconID, col.decideAfter, col.targetDate, currency, wishID, userID,
	); err != nil {
		log.Println("Error updating wish:", err)
		return c.JSON(500, "internal server error")
	}
	if err := tx.Commit(); err != nil {
		log.Println("Error committing wish:", err)
		return c.JSON(500, "internal server error")
	}
	return s.respond(c, userID, wishID)
}

// convertPrices restates the price log in a new currency at today's rate;
// the money set aside stays where it is, in its accounts' currencies.
func (s *Service) convertPrices(ctx context.Context, tx *sql.Tx, wishID uuid.UUID, from, to string, today time.Time) error {
	rates, err := s.FX.LoadTable(ctx, today, today, []string{from, to})
	if err != nil {
		return err
	}
	rate, ok := rates.Rate(from, to, today)
	if !ok {
		return errUnrated
	}
	_, err = tx.Exec(`UPDATE wish_prices SET amount = round(amount * $1, 2) WHERE wish_id = $2`, rate, wishID)
	return err
}

// DeleteWish - DELETE /users/me/wishes/:id - wrapped in requireAuth.
// Cascades to its prices, money and auto-save, freeing what it set aside.
func (s *Service) DeleteWish(c *echo.Context) error {
	userID := auth.UserIDFromContext(c)
	wishID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(400, "invalid wish id")
	}
	res, err := s.DB.Exec(`DELETE FROM wishes WHERE id=$1 AND user_id=$2`, wishID, userID)
	if err != nil {
		log.Println("Error deleting wish:", err)
		return c.JSON(500, "internal server error")
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return c.JSON(404, errNotFound.Error())
	}
	return c.NoContent(204)
}

// SetPrice - POST /users/me/wishes/:id/prices - wrapped in requireAuth.
// Today's price in the wish's currency; a second one the same day
// corrects it.
func (s *Service) SetPrice(c *echo.Context) error {
	userID := auth.UserIDFromContext(c)
	wishID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(400, "invalid wish id")
	}
	var req struct {
		Amount float64 `json:"amount"`
	}
	if err := c.Bind(&req); err != nil {
		return c.JSON(400, "invalid request body")
	}
	if req.Amount <= 0 {
		return c.JSON(400, "price must be positive")
	}
	var owned bool
	if err := s.DB.QueryRow(`SELECT EXISTS(SELECT 1 FROM wishes WHERE id=$1 AND user_id=$2)`, wishID, userID).Scan(&owned); err != nil {
		log.Println("Error loading wish:", err)
		return c.JSON(500, "internal server error")
	}
	if !owned {
		return c.JSON(404, errNotFound.Error())
	}
	if err := recordPrice(s.DB, wishID, req.Amount, user.Today(s.DB, userID)); err != nil {
		log.Println("Error recording wish price:", err)
		return c.JSON(500, "internal server error")
	}
	return s.respond(c, userID, wishID)
}

func moneyErrorResponse(c *echo.Context, err error) error {
	switch {
	case errors.Is(err, errNotFound):
		return c.JSON(404, err.Error())
	case errors.Is(err, errAccount), errors.Is(err, errUnrated), errors.Is(err, errOneAmount):
		return c.JSON(400, err.Error())
	default:
		log.Println("Error setting money aside:", err)
		return c.JSON(500, "internal server error")
	}
}

type contributeRequest struct {
	AccountID string `json:"accountId"`
	accountAmount
	// Force skips the free-money confirmation - set once the user has seen
	// the warning and chose to continue anyway.
	Force bool `json:"force"`
}

// Contribute - POST /users/me/wishes/:id/contribute - wrapped in
// requireAuth. A one-off deposit on one account; doesn't touch the
// auto-save.
func (s *Service) Contribute(c *echo.Context) error {
	userID := auth.UserIDFromContext(c)
	wishID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(400, "invalid wish id")
	}
	var req contributeRequest
	if err := c.Bind(&req); err != nil {
		return c.JSON(400, "invalid request body")
	}
	accountID, err := uuid.Parse(req.AccountID)
	if err != nil {
		return c.JSON(400, errAccount.Error())
	}
	amount, err := s.inAccount(c.Request().Context(), userID, wishID, accountID, req.accountAmount)
	if err != nil {
		return moneyErrorResponse(c, err)
	}
	if amount <= 0 {
		return c.JSON(400, "amount must be positive")
	}
	confirm, err := s.setAside(userID, wishID, []holdingChange{{accountID: accountID, delta: amount}}, "manual", req.Force)
	if err != nil {
		return moneyErrorResponse(c, err)
	}
	if confirm != nil {
		return c.JSON(200, confirm)
	}
	return s.respond(c, userID, wishID)
}

type setHoldingsRequest struct {
	Holdings []struct {
		AccountID string `json:"accountId"`
		accountAmount
	} `json:"holdings"`
	Force bool `json:"force"`
}

// SetHoldings - PUT /users/me/wishes/:id/holdings - wrapped in requireAuth.
// Sets what the wish holds on each named account (0 releases it); accounts
// not named keep theirs. Each change is one 'adjustment' entry, so the
// ledger stays an honest append-only record.
func (s *Service) SetHoldings(c *echo.Context) error {
	userID := auth.UserIDFromContext(c)
	wishID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(400, "invalid wish id")
	}
	var req setHoldingsRequest
	if err := c.Bind(&req); err != nil {
		return c.JSON(400, "invalid request body")
	}
	targets := map[uuid.UUID]float64{}
	for _, h := range req.Holdings {
		accountID, err := uuid.Parse(h.AccountID)
		if err != nil {
			return c.JSON(400, errAccount.Error())
		}
		amount, err := s.inAccount(c.Request().Context(), userID, wishID, accountID, h.accountAmount)
		if err != nil {
			return moneyErrorResponse(c, err)
		}
		if amount < 0 {
			return c.JSON(400, "amounts can't be negative")
		}
		if _, dup := targets[accountID]; dup {
			return c.JSON(400, "each account at most once")
		}
		targets[accountID] = amount
	}
	var owned bool
	if err := s.DB.QueryRow("SELECT EXISTS(SELECT 1 FROM wishes WHERE id=$1 AND user_id=$2)", wishID, userID).Scan(&owned); err != nil {
		return moneyErrorResponse(c, err)
	}
	if !owned {
		return c.JSON(404, errNotFound.Error())
	}
	changes, err := s.holdingTargets(wishID, targets)
	if err != nil {
		return moneyErrorResponse(c, err)
	}
	if len(changes) > 0 {
		confirm, err := s.setAside(userID, wishID, changes, "adjustment", req.Force)
		if err != nil {
			return moneyErrorResponse(c, err)
		}
		if confirm != nil {
			return c.JSON(200, confirm)
		}
	}
	return s.respond(c, userID, wishID)
}
