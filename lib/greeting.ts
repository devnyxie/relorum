// A pool of time-of-day greetings, several per bucket, in the spirit of
// Claude.ai's rotating chat greetings - late night specifically gets a few
// knowingly-teasing variants instead of just repeating "Good evening" every
// time someone opens the app after midnight.
const GREETINGS: Record<"morning" | "afternoon" | "evening" | "night", string[]> = {
  morning: [
    "Good morning{name}",
    "Morning{name}",
    "Rise and shine{name}",
    "Hope you slept well{name}",
  ],
  afternoon: [
    "Good afternoon{name}",
    "Afternoon{name}",
    "Hope your day's going well{name}",
  ],
  evening: [
    "Good evening{name}",
    "Evening{name}",
    "Hope you had a good day{name}",
  ],
  night: [
    "Good evening{name}",
    "Staying up late{name}?",
    "Burning the midnight oil{name}?",
    "Still up{name}?",
    "Working late{name}?",
    "Up late{name}?",
  ],
};

function bucketForHour(hour: number): keyof typeof GREETINGS {
  if (hour >= 5 && hour < 12) return "morning";
  if (hour >= 12 && hour < 17) return "afternoon";
  if (hour >= 17 && hour < 22) return "evening";
  return "night";
}

// Picks one greeting at random from whatever bucket the given hour falls
// into - call this once per mount (e.g. via useMemo), not on every render,
// or the text will jump around while the page is open.
export function pickGreeting(hour: number, firstName?: string): string {
  const pool = GREETINGS[bucketForHour(hour)];
  const template = pool[Math.floor(Math.random() * pool.length)];
  return template.replace("{name}", firstName ? `, ${firstName}` : "");
}
