// Package mail sends the few emails Relorum needs (sign-up and recovery
// codes) through any SMTP server. Without one the instance runs fine:
// addresses aren't verified by email and passwords are reset from the
// command line.
package mail

import (
	"bytes"
	"context"
	"crypto/rand"
	"crypto/tls"
	"encoding/hex"
	"fmt"
	"log"
	"mime"
	"mime/multipart"
	"mime/quotedprintable"
	"net"
	"net/mail"
	"net/smtp"
	"net/textproto"
	"os"
	"strconv"
	"strings"
	"time"
)

type Message struct {
	To      string
	Subject string
	Text    string
	HTML    string
}

type Mailer interface {
	Send(ctx context.Context, msg Message) error
}

// FromEnv returns nil when SMTP isn't configured.
func FromEnv() Mailer {
	host, from := os.Getenv("SMTP_HOST"), os.Getenv("MAIL_FROM")
	if host == "" || from == "" {
		log.Println("Email disabled (SMTP_HOST or MAIL_FROM unset): sign-ups aren't verified by email; reset passwords with `relorum reset-password`")
		return nil
	}
	if _, err := mail.ParseAddress(from); err != nil {
		log.Printf("Email disabled: MAIL_FROM %q is not an address: %v", from, err)
		return nil
	}
	port := 587
	if p := os.Getenv("SMTP_PORT"); p != "" {
		n, err := strconv.Atoi(p)
		if err != nil {
			log.Printf("Email disabled: SMTP_PORT %q is not a number", p)
			return nil
		}
		port = n
	}
	security, err := parseSecurity(os.Getenv("SMTP_TLS"), port)
	if err != nil {
		log.Printf("Email disabled: %v", err)
		return nil
	}
	return &SMTP{
		Host:     host,
		Port:     port,
		Security: security,
		Username: os.Getenv("SMTP_USERNAME"),
		Password: os.Getenv("SMTP_PASSWORD"),
		From:     from,
	}
}

// Security is how the connection to the SMTP server is encrypted.
type Security string

const (
	Implicit Security = "implicit"
	StartTLS Security = "starttls"
	// Plain is for a relay on the same machine or network (Postfix,
	// Mailpit) that has no certificate.
	Plain Security = "off"
)

// parseSecurity reads SMTP_TLS. Unset means implicit TLS on 465 and
// STARTTLS everywhere else.
func parseSecurity(value string, port int) (Security, error) {
	switch s := Security(strings.ToLower(strings.TrimSpace(value))); s {
	case "":
		if port == 465 {
			return Implicit, nil
		}
		return StartTLS, nil
	case Implicit, StartTLS, Plain:
		return s, nil
	default:
		return "", fmt.Errorf("SMTP_TLS %q must be implicit, starttls or off", value)
	}
}

type SMTP struct {
	Host, Username, Password, From string
	Port                           int
	Security                       Security
}

func (s *SMTP) Send(ctx context.Context, msg Message) error {
	body, err := encode(s.From, msg)
	if err != nil {
		return err
	}
	addr := net.JoinHostPort(s.Host, strconv.Itoa(s.Port))
	dialer := &net.Dialer{Timeout: 10 * time.Second}
	var conn net.Conn
	if s.Security == Implicit {
		conn, err = (&tls.Dialer{NetDialer: dialer, Config: &tls.Config{ServerName: s.Host}}).DialContext(ctx, "tcp", addr)
	} else {
		conn, err = dialer.DialContext(ctx, "tcp", addr)
	}
	if err != nil {
		return err
	}
	if deadline, ok := ctx.Deadline(); ok {
		conn.SetDeadline(deadline)
	} else {
		conn.SetDeadline(time.Now().Add(30 * time.Second))
	}
	c, err := smtp.NewClient(conn, s.Host)
	if err != nil {
		conn.Close()
		return err
	}
	defer c.Close()
	if s.Security == StartTLS {
		if ok, _ := c.Extension("STARTTLS"); !ok {
			return fmt.Errorf("smtp: %s doesn't offer STARTTLS", s.Host)
		}
		if err := c.StartTLS(&tls.Config{ServerName: s.Host}); err != nil {
			return err
		}
	}
	if s.Username != "" {
		if err := c.Auth(smtp.PlainAuth("", s.Username, s.Password, s.Host)); err != nil {
			return err
		}
	}
	from, _ := mail.ParseAddress(s.From)
	if err := c.Mail(from.Address); err != nil {
		return err
	}
	if err := c.Rcpt(msg.To); err != nil {
		return err
	}
	w, err := c.Data()
	if err != nil {
		return err
	}
	if _, err := w.Write(body); err != nil {
		return err
	}
	if err := w.Close(); err != nil {
		return err
	}
	return c.Quit()
}

// encode builds a multipart/alternative message: plain text, then HTML.
func encode(from string, msg Message) ([]byte, error) {
	var buf bytes.Buffer
	mw := multipart.NewWriter(&buf)
	id := make([]byte, 12)
	rand.Read(id)
	fromAddr, _ := mail.ParseAddress(from)
	_, domain, _ := strings.Cut(fromAddr.Address, "@")
	header := fmt.Sprintf(
		"From: %s\r\nTo: %s\r\nSubject: %s\r\nDate: %s\r\nMessage-ID: <%s@%s>\r\nMIME-Version: 1.0\r\nContent-Type: multipart/alternative; boundary=%s\r\n\r\n",
		from, msg.To, mime.QEncoding.Encode("utf-8", msg.Subject), time.Now().Format(time.RFC1123Z), hex.EncodeToString(id), domain, mw.Boundary(),
	)
	out := bytes.NewBufferString(header)
	for _, part := range []struct{ kind, content string }{{"text/plain", msg.Text}, {"text/html", msg.HTML}} {
		if part.content == "" {
			continue
		}
		pw, err := mw.CreatePart(textproto.MIMEHeader{
			"Content-Type":              {part.kind + "; charset=utf-8"},
			"Content-Transfer-Encoding": {"quoted-printable"},
		})
		if err != nil {
			return nil, err
		}
		qp := quotedprintable.NewWriter(pw)
		if _, err := qp.Write([]byte(part.content)); err != nil {
			return nil, err
		}
		qp.Close()
	}
	if err := mw.Close(); err != nil {
		return nil, err
	}
	out.Write(buf.Bytes())
	return out.Bytes(), nil
}
