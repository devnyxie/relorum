package bank

import (
	"time"
)

// Trigger is why a sync runs; it mirrors the bank_sync_trigger enum.
type Trigger string

const (
	TriggerConnect   Trigger = "connect"
	TriggerManual    Trigger = "manual"
	TriggerAppOpen   Trigger = "app_open"
	TriggerScheduled Trigger = "scheduled"
)

// userPresent: the account holder asked for this read, so the bank may be
// told who they are (PSU headers) and it doesn't count as unattended.
func (t Trigger) userPresent() bool { return t != TriggerScheduled }

const (
	// PSD2 RTS art. 36(5): at most four unattended reads per account a day.
	maxUnattendedPerDay = 4
	// Unattended reads are spread out, and none soon after any other read.
	unattendedSpacing = 6 * time.Hour
	// Opening the app refreshes data this old.
	appOpenStaleAfter = time.Hour
	// "Sync now" can't be hammered.
	manualSpacing = 5 * time.Minute
	// After the bank says "too many requests", everyone waits.
	rateLimitPause = 6 * time.Hour
)

// pastRun is what the policy needs to know about one earlier sync of a
// connection.
type pastRun struct {
	Trigger     Trigger
	StartedAt   time.Time
	RateLimited bool
}

// nextSyncAt says when a sync with this trigger may start, given the
// connection's runs from the last day (newest first); a time not after now
// means it may start now. A connection with a never-synced account always
// may: there's nothing to protect yet.
func nextSyncAt(trigger Trigger, recent []pastRun, hasUnsynced bool, now time.Time) time.Time {
	if trigger == TriggerConnect || hasUnsynced || len(recent) == 0 {
		return now
	}
	next := now
	later := func(t time.Time) {
		if t.After(next) {
			next = t
		}
	}
	last := recent[0]
	for _, r := range recent {
		if r.RateLimited {
			later(r.StartedAt.Add(rateLimitPause))
			break
		}
	}

	switch trigger {
	case TriggerManual:
		later(last.StartedAt.Add(manualSpacing))
	case TriggerAppOpen:
		later(last.StartedAt.Add(appOpenStaleAfter))
	case TriggerScheduled:
		later(last.StartedAt.Add(unattendedSpacing))
		var unattended []time.Time
		for _, r := range recent {
			if r.Trigger == TriggerScheduled && r.StartedAt.After(now.Add(-24*time.Hour)) {
				unattended = append(unattended, r.StartedAt)
			}
		}
		if len(unattended) >= maxUnattendedPerDay {
			// The oldest of the last four has to leave the 24h window.
			later(unattended[maxUnattendedPerDay-1].Add(24 * time.Hour))
		}
	}
	return next
}
