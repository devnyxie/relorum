package instance

import (
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	"encoding/base64"
	"errors"
	"log"
	"strings"
	"time"

	"github.com/devnyxie/relorum/auth"
	"github.com/google/uuid"
	"github.com/labstack/echo/v5"
)

const (
	defaultInviteDays = 7
	maxInviteDays     = 30
	maxNoteLength     = 80
)

func newToken() (string, error) {
	b := make([]byte, 32)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	return base64.RawURLEncoding.EncodeToString(b), nil
}

func hashToken(token string) []byte {
	sum := sha256.Sum256([]byte(token))
	return sum[:]
}

type Invite struct {
	ID         uuid.UUID  `json:"id"`
	Note       *string    `json:"note"`
	CreatedAt  time.Time  `json:"created_at"`
	ExpiresAt  time.Time  `json:"expires_at"`
	AcceptedAt *time.Time `json:"accepted_at"`
	AcceptedBy *string    `json:"accepted_by_name"`
	RevokedAt  *time.Time `json:"revoked_at"`
}

// ListInvites - GET /instance/invites (owner).
func (s *Service) ListInvites(c *echo.Context) error {
	rows, err := s.DB.Query(
		`SELECT i.id, i.note, i.created_at, i.expires_at, i.accepted_at, NULLIF(btrim(u.first_name || ' ' || u.last_name), ''), i.revoked_at
		 FROM invites i LEFT JOIN users u ON u.id = i.accepted_by
		 ORDER BY i.created_at DESC`,
	)
	if err != nil {
		log.Println("Error listing invites:", err)
		return c.JSON(500, "internal server error")
	}
	defer rows.Close()
	out := []Invite{}
	for rows.Next() {
		var i Invite
		if err := rows.Scan(&i.ID, &i.Note, &i.CreatedAt, &i.ExpiresAt, &i.AcceptedAt, &i.AcceptedBy, &i.RevokedAt); err != nil {
			log.Println("Error scanning invite:", err)
			return c.JSON(500, "internal server error")
		}
		out = append(out, i)
	}
	return c.JSON(200, out)
}

type createInviteRequest struct {
	Note string `json:"note"`
	Days int    `json:"days"`
}

type createdInvite struct {
	Invite
	// Token is shown this once; only its hash is stored.
	Token string `json:"token"`
}

// CreateInvite stores a new invite and returns its token, the only time
// the token exists outside the link.
func CreateInvite(q Querier, createdBy uuid.UUID, note string, days int) (string, Invite, error) {
	token, err := newToken()
	if err != nil {
		return "", Invite{}, err
	}
	var i Invite
	err = q.QueryRow(
		`INSERT INTO invites (token_hash, created_by, note, expires_at) VALUES ($1, $2, NULLIF($3, ''), now() + make_interval(days => $4))
		 RETURNING id, note, created_at, expires_at`,
		hashToken(token), createdBy, note, days,
	).Scan(&i.ID, &i.Note, &i.CreatedAt, &i.ExpiresAt)
	return token, i, err
}

// HandleCreateInvite - POST /instance/invites (owner).
func (s *Service) HandleCreateInvite(c *echo.Context) error {
	var req createInviteRequest
	if err := c.Bind(&req); err != nil {
		return c.JSON(400, "invalid JSON body")
	}
	days := req.Days
	if days == 0 {
		days = defaultInviteDays
	}
	if days < 1 || days > maxInviteDays {
		return c.JSON(400, "an invite lasts between 1 and 30 days")
	}
	note := strings.TrimSpace(req.Note)
	if len([]rune(note)) > maxNoteLength {
		return c.JSON(400, "note is too long")
	}
	var out createdInvite
	var err error
	out.Token, out.Invite, err = CreateInvite(s.DB, auth.UserIDFromContext(c), note, days)
	if err != nil {
		log.Println("Error creating invite:", err)
		return c.JSON(500, "internal server error")
	}
	return c.JSON(201, out)
}

// RevokeInvite - DELETE /instance/invites/:id (owner). An accepted invite
// stays as a record of who joined.
func (s *Service) RevokeInvite(c *echo.Context) error {
	id, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(400, "invalid invite id")
	}
	res, err := s.DB.Exec(`UPDATE invites SET revoked_at = now() WHERE id = $1 AND accepted_at IS NULL AND revoked_at IS NULL`, id)
	if err != nil {
		log.Println("Error revoking invite:", err)
		return c.JSON(500, "internal server error")
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return c.JSON(404, "no open invite with that id")
	}
	return c.NoContent(204)
}

type invitePreview struct {
	InvitedBy string `json:"invited_by"`
}

// PreviewInvite - GET /instance/invites/preview?token=..., public: lets the
// sign-up page greet an invited visitor, or say the link is no good.
func (s *Service) PreviewInvite(c *echo.Context) error {
	var p invitePreview
	err := s.DB.QueryRow(
		`SELECT u.first_name FROM invites i JOIN users u ON u.id = i.created_by
		 WHERE i.token_hash = $1 AND i.accepted_at IS NULL AND i.revoked_at IS NULL AND i.expires_at > now()`,
		hashToken(c.QueryParam("token")),
	).Scan(&p.InvitedBy)
	if errors.Is(err, sql.ErrNoRows) {
		return c.JSON(404, "this invite link has expired or was already used")
	}
	if err != nil {
		log.Println("Error previewing invite:", err)
		return c.JSON(500, "internal server error")
	}
	return c.JSON(200, p)
}

type Person struct {
	ID        uuid.UUID `json:"id"`
	FirstName string    `json:"first_name"`
	LastName  string    `json:"last_name"`
	Email     string    `json:"email"`
	Role      Role      `json:"role"`
	CreatedAt time.Time `json:"created_at"`
	// When their profile picture last changed; nil without one.
	AvatarUpdatedAt *time.Time `json:"avatar_updated_at"`
}

// ListMembers - GET /instance/members (owner and admins).
func (s *Service) ListMembers(c *echo.Context) error {
	rows, err := s.DB.Query(
		`SELECT u.id, u.first_name, u.last_name, u.email, u.role, u.created_at, a.updated_at
		 FROM users u LEFT JOIN user_avatars a ON a.user_id = u.id
		 ORDER BY u.role, u.created_at`)
	if err != nil {
		log.Println("Error listing members:", err)
		return c.JSON(500, "internal server error")
	}
	defer rows.Close()
	out := []Person{}
	for rows.Next() {
		var m Person
		if err := rows.Scan(&m.ID, &m.FirstName, &m.LastName, &m.Email, &m.Role, &m.CreatedAt, &m.AvatarUpdatedAt); err != nil {
			log.Println("Error scanning member:", err)
			return c.JSON(500, "internal server error")
		}
		out = append(out, m)
	}
	return c.JSON(200, out)
}

var (
	ErrNoSuchMember = errors.New("no such member")
	ErrRemoveOwner  = errors.New("the owner can't be removed; hand the instance over first")
	ErrRemoveAdmin  = errors.New("only the owner can remove an admin")
	ErrOwnerRole    = errors.New("the owner's role can't be changed here")
	ErrUnknownRole  = errors.New("role must be admin or member")
)

// RemovableMember checks the actor may remove this account: never the
// owner, and an admin only by the owner. Removing yourself is deleting
// your account, which has its own place.
func (s *Service) RemovableMember(actor, id uuid.UUID) error {
	if actor == id {
		return ErrNoSuchMember
	}
	target, err := s.RoleOf(id)
	if err != nil {
		return err
	}
	switch target {
	case "":
		return ErrNoSuchMember
	case Owner:
		return ErrRemoveOwner
	case Admin:
		if role, err := s.RoleOf(actor); err != nil {
			return err
		} else if role != Owner {
			return ErrRemoveAdmin
		}
	}
	return nil
}

// SetRole makes a member an admin or back; the owner stays the owner.
func (s *Service) SetRole(id uuid.UUID, role Role) error {
	if role != Admin && role != Member {
		return ErrUnknownRole
	}
	res, err := s.DB.Exec(`UPDATE users SET role = $2 WHERE id = $1 AND role <> 'owner'`, id, role)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		if current, err := s.RoleOf(id); err != nil {
			return err
		} else if current == Owner {
			return ErrOwnerRole
		}
		return ErrNoSuchMember
	}
	return nil
}

// UpdateMemberRole - PUT /instance/members/:id/role (owner).
func (s *Service) UpdateMemberRole(c *echo.Context) error {
	id, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(404, ErrNoSuchMember.Error())
	}
	var req struct {
		Role Role `json:"role"`
	}
	if err := c.Bind(&req); err != nil {
		return c.JSON(400, "invalid request body")
	}
	switch err := s.SetRole(id, req.Role); {
	case errors.Is(err, ErrNoSuchMember):
		return c.JSON(404, err.Error())
	case errors.Is(err, ErrUnknownRole), errors.Is(err, ErrOwnerRole):
		return c.JSON(400, err.Error())
	case err != nil:
		log.Println("Error setting role:", err)
		return c.JSON(500, "internal server error")
	}
	return c.NoContent(204)
}
