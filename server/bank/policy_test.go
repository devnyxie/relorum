package bank

import (
	"testing"
	"time"
)

func TestNextSyncAt(t *testing.T) {
	now := time.Date(2026, 12, 12, 12, 0, 0, 0, time.UTC)
	ago := func(d time.Duration) time.Time { return now.Add(-d) }
	run := func(tr Trigger, d time.Duration) pastRun { return pastRun{Trigger: tr, StartedAt: ago(d)} }

	cases := []struct {
		name        string
		trigger     Trigger
		recent      []pastRun
		hasUnsynced bool
		want        time.Time
	}{
		{"first sync ever", TriggerScheduled, nil, false, now},
		{"connecting always syncs", TriggerConnect, []pastRun{run(TriggerManual, time.Minute)}, false, now},
		{"a never-synced account always syncs", TriggerScheduled, []pastRun{run(TriggerScheduled, time.Hour)}, true, now},
		{"manual right after a sync waits a few minutes", TriggerManual, []pastRun{run(TriggerScheduled, 2 * time.Minute)}, false, ago(2 * time.Minute).Add(manualSpacing)},
		{"manual later is fine", TriggerManual, []pastRun{run(TriggerScheduled, 10 * time.Minute)}, false, now},
		{"opening the app with fresh data", TriggerAppOpen, []pastRun{run(TriggerManual, 20 * time.Minute)}, false, ago(20 * time.Minute).Add(time.Hour)},
		{"opening the app with stale data", TriggerAppOpen, []pastRun{run(TriggerScheduled, 2 * time.Hour)}, false, now},
		{"scheduled keeps its distance from any read", TriggerScheduled, []pastRun{run(TriggerAppOpen, time.Hour)}, false, ago(time.Hour).Add(6 * time.Hour)},
		{"scheduled after six quiet hours", TriggerScheduled, []pastRun{run(TriggerScheduled, 7 * time.Hour)}, false, now},
		{
			"four unattended reads a day at most",
			TriggerScheduled,
			[]pastRun{run(TriggerScheduled, 6*time.Hour + time.Minute), run(TriggerScheduled, 12 * time.Hour), run(TriggerScheduled, 18 * time.Hour), run(TriggerScheduled, 23 * time.Hour)},
			false,
			ago(23 * time.Hour).Add(24 * time.Hour),
		},
		{
			"user reads don't count toward the four",
			TriggerScheduled,
			[]pastRun{run(TriggerManual, 7 * time.Hour), run(TriggerScheduled, 12 * time.Hour), run(TriggerAppOpen, 13 * time.Hour), run(TriggerScheduled, 18 * time.Hour), run(TriggerScheduled, 23 * time.Hour)},
			false,
			now,
		},
		{
			"a rate limit pauses everything but connecting",
			TriggerManual,
			[]pastRun{{Trigger: TriggerScheduled, StartedAt: ago(time.Hour), RateLimited: true}},
			false,
			ago(time.Hour).Add(rateLimitPause),
		},
	}
	for _, c := range cases {
		if got := nextSyncAt(c.trigger, c.recent, c.hasUnsynced, now); !got.Equal(c.want) {
			t.Errorf("%s: next = %v, want %v", c.name, got.Sub(now), c.want.Sub(now))
		}
	}
}
