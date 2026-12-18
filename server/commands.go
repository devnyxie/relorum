package main

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"io"
	"os"
	"time"

	"github.com/devnyxie/relorum/demo"
	"github.com/devnyxie/relorum/fsq"
	"github.com/devnyxie/relorum/instance"
	"github.com/devnyxie/relorum/objectstore"
	"github.com/google/uuid"
)

// version is stamped at build time (-ldflags "-X main.version=1.2.3").
var version = "dev"

const usage = `usage: relorum [command]

With no command, migrates the database and serves the API.

  migrate                 apply database migrations and exit
  set-owner <email>       hand the instance to this account
  reset-password <email>  give this account a new random password
  verify-email <email>    mark this account's address as verified
  send-test-email <email> send a test email and print the mail server's reply
  reseed-demo             rebuild the demo accounts (SEED_DEV_DATA=true only)
  import-places <country> download and load a country's place data, e.g. pl
  remove-places <country> delete a country's place data
  import-minio-icons      copy uploaded icons from MinIO (MINIO_* env) into the database
  version                 print the version`

// runCommand runs a one-off administrative command instead of the server.
// Migrations have already run by the time it's called.
func (a *App) runCommand(name string, args []string) error {
	arg := func() (string, error) {
		if len(args) != 1 {
			return "", fmt.Errorf("%s needs exactly one argument\n\n%s", name, usage)
		}
		return args[0], nil
	}
	switch name {
	case "migrate":
		return nil
	case "set-owner":
		email, err := arg()
		if err != nil {
			return err
		}
		if err := instance.SetOwner(a.DB, email); err != nil {
			return err
		}
		fmt.Printf("%s now owns this instance.\n", email)
		return nil
	case "reset-password":
		email, err := arg()
		if err != nil {
			return err
		}
		password, err := a.User.ResetPasswordOffline(email)
		if err != nil {
			return err
		}
		fmt.Printf("New password for %s: %s\nSign in with it, then change it under Settings > Account.\n", email, password)
		return nil
	case "verify-email":
		email, err := arg()
		if err != nil {
			return err
		}
		if err := a.User.VerifyEmailOffline(email); errors.Is(err, sql.ErrNoRows) {
			return errors.New("no account with that email")
		} else if err != nil {
			return err
		}
		fmt.Printf("%s is verified. It can sign in with its password now.\n", email)
		return nil
	case "send-test-email":
		email, err := arg()
		if err != nil {
			return err
		}
		ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
		defer cancel()
		if err := a.User.SendTestEmail(ctx, email); err != nil {
			return fmt.Errorf("sending failed: %w", err)
		}
		fmt.Printf("Sent. Check %s, including its spam folder.\n", email)
		return nil
	case "reseed-demo":
		if os.Getenv("SEED_DEV_DATA") != "true" {
			return errors.New("reseed-demo needs SEED_DEV_DATA=true; it never runs outside development")
		}
		seeder := a.demoSeeder()
		if err := seeder.Reset(); err != nil {
			return fmt.Errorf("resetting demo accounts: %w", err)
		}
		return seeder.Seed()
	case "import-places":
		country, err := arg()
		if err != nil {
			return err
		}
		return a.importPlaces(country)
	case "remove-places":
		country, err := arg()
		if err != nil {
			return err
		}
		return a.removePlaces(country)
	case "import-minio-icons":
		return a.importMinioIcons()
	default:
		return errors.New(usage)
	}
}

func (a *App) importPlaces(country string) error {
	country, err := fsq.NormalizeCountry(country)
	if err != nil {
		return err
	}
	ctx := context.Background()
	fmt.Printf("Downloading place data for %s...\n", country)
	path, err := fsq.Download(ctx, country)
	if errors.Is(err, fsq.ErrNoDataset) {
		return fmt.Errorf("no place data is published for %s yet; see %s", country, placesDocs)
	}
	if err != nil {
		return err
	}
	defer os.Remove(path)

	fmt.Println("Loading it into the database; this takes a few minutes...")
	n, err := a.FSQ.Import(ctx, country, path)
	if err != nil {
		return err
	}
	fmt.Printf("Loaded %d places in %s.\n", n, country)
	return a.recategorizeCountry(country)
}

func (a *App) removePlaces(country string) error {
	country, err := fsq.NormalizeCountry(country)
	if err != nil {
		return err
	}
	removed, err := a.FSQ.Remove(country)
	if err != nil {
		return err
	}
	if !removed {
		fmt.Printf("There was no place data for %s.\n", country)
		return nil
	}
	fmt.Printf("Removed the place data for %s. Payments already categorized with it keep their category.\n", country)
	return nil
}

const placesDocs = "https://relorum.com/docs/place-data/"

// recategorizeCountry re-runs categorization for everyone whose payments
// the new place data can now recognize. Categories people set by hand stay.
func (a *App) recategorizeCountry(country string) error {
	rows, err := a.DB.Query(`
		SELECT DISTINCT u.id FROM users u
		JOIN bank_connections bc ON bc.user_id = u.id
		WHERE u.country = $1`, country)
	if err != nil {
		return err
	}
	var users []uuid.UUID
	for rows.Next() {
		var id uuid.UUID
		if err := rows.Scan(&id); err != nil {
			rows.Close()
			return err
		}
		users = append(users, id)
	}
	rows.Close()
	if len(users) == 0 {
		return nil
	}

	fmt.Printf("Recategorizing payments for %d %s...\n", len(users), plural(len(users), "person", "people"))
	changed := 0
	for _, id := range users {
		n, err := a.Expenses.RecategorizeAll(id, func(int, int) {})
		if err != nil {
			return err
		}
		changed += n
	}
	fmt.Printf("Done: %d %s changed category.\n", changed, plural(changed, "payment", "payments"))
	return nil
}

func plural(n int, one, many string) string {
	if n == 1 {
		return one
	}
	return many
}

func (a *App) demoSeeder() demo.Seeder {
	return demo.Seeder{DB: a.DB, Bank: a.Bank}
}

// importMinioIcons moves icons uploaded before they lived in Postgres. Safe
// to run again: only icons still without an image are fetched.
func (a *App) importMinioIcons() error {
	store, err := objectstore.NewMinioStoreFromEnv("custom-icons")
	if err != nil {
		return err
	}
	rows, err := a.DB.Query(`SELECT id FROM custom_icons WHERE png IS NULL`)
	if err != nil {
		return err
	}
	var ids []uuid.UUID
	for rows.Next() {
		var id uuid.UUID
		if err := rows.Scan(&id); err != nil {
			rows.Close()
			return err
		}
		ids = append(ids, id)
	}
	rows.Close()
	ctx := context.Background()
	copied := 0
	for _, id := range ids {
		obj, err := store.Get(ctx, id.String()+".png")
		if err != nil {
			fmt.Printf("skipping %s: %v\n", id, err)
			continue
		}
		data, err := io.ReadAll(obj)
		obj.Close()
		if err != nil {
			fmt.Printf("skipping %s: %v\n", id, err)
			continue
		}
		if _, err := a.DB.Exec(`UPDATE custom_icons SET png = $1 WHERE id = $2`, data, id); err != nil {
			return err
		}
		copied++
	}
	fmt.Printf("Copied %d of %d icons.\n", copied, len(ids))
	return nil
}
