// Package mail sends transactional email (sign-in and recovery codes).
// Resend in any configured environment; without RESEND_API_KEY messages are
// only logged, so local development never needs a mail account.
package mail

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net/http"
	"os"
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

// FromEnv picks Resend when RESEND_API_KEY and MAIL_FROM are set, else the
// log mailer.
func FromEnv() Mailer {
	key, from := os.Getenv("RESEND_API_KEY"), os.Getenv("MAIL_FROM")
	if key == "" || from == "" {
		log.Println("Email delivery disabled (RESEND_API_KEY or MAIL_FROM unset): messages are logged")
		return LogMailer{}
	}
	return &Resend{APIKey: key, From: from, HTTP: &http.Client{Timeout: 10 * time.Second}}
}

type Resend struct {
	APIKey string
	From   string
	HTTP   *http.Client
}

func (r *Resend) Send(ctx context.Context, msg Message) error {
	body, err := json.Marshal(map[string]any{
		"from":    r.From,
		"to":      []string{msg.To},
		"subject": msg.Subject,
		"text":    msg.Text,
		"html":    msg.HTML,
	})
	if err != nil {
		return err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, "https://api.resend.com/emails", bytes.NewReader(body))
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", "Bearer "+r.APIKey)
	req.Header.Set("Content-Type", "application/json")
	res, err := r.HTTP.Do(req)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	if res.StatusCode >= 300 {
		detail, _ := io.ReadAll(io.LimitReader(res.Body, 512))
		return fmt.Errorf("resend: %s: %s", res.Status, detail)
	}
	return nil
}

// LogMailer prints messages instead of sending them (local development).
type LogMailer struct{}

func (LogMailer) Send(_ context.Context, msg Message) error {
	log.Printf("Email to %s - %s\n%s", msg.To, msg.Subject, msg.Text)
	return nil
}
