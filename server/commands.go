package main

import (
	"errors"
	"fmt"
	"os"

	"github.com/devnyxie/relorum/demo"
	"github.com/devnyxie/relorum/instance"
)

// version is stamped at build time (-ldflags "-X main.version=1.2.3").
var version = "dev"

const usage = `usage: relorum [command]

With no command, migrates the database and serves the API.

  migrate                 apply database migrations and exit
  set-owner <email>       hand the instance to this account
  reset-password <email>  give this account a new random password
  reseed-demo             rebuild the demo accounts (SEED_DEV_DATA=true only)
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
	case "version":
		fmt.Println(version)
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
	case "reseed-demo":
		if os.Getenv("SEED_DEV_DATA") != "true" {
			return errors.New("reseed-demo needs SEED_DEV_DATA=true; it never runs outside development")
		}
		seeder := a.demoSeeder()
		if err := seeder.Reset(); err != nil {
			return fmt.Errorf("resetting demo accounts: %w", err)
		}
		return seeder.Seed()
	default:
		return errors.New(usage)
	}
}

func (a *App) demoSeeder() demo.Seeder {
	return demo.Seeder{DB: a.DB, Bank: a.Bank}
}
