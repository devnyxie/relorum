export const CURRENT_USER_NAME = "Tim";

export type ItemType = "consumable" | "subscription" | "durable" | "obligation";

export type EventKind = "purchase" | "replacement" | "renewal" | "payment";

export interface HistoryEvent {
  id: string;
  date: string; // ISO yyyy-mm-dd
  kind: EventKind;
  price?: number;
}

export interface Item {
  id: string;
  name: string;
  type: ItemType;
  category: string;
  avgIntervalDays: number;
  lastLogged: string; // ISO yyyy-mm-dd
  predictedNext: string; // ISO yyyy-mm-dd
  notes?: string;
  history: HistoryEvent[];
}

export const TYPE_META: Record<
  ItemType,
  { label: string; colorVar: string; dotClass: string; textClass: string }
> = {
  consumable: {
    label: "consumable",
    colorVar: "var(--type-consumable)",
    dotClass: "bg-type-consumable",
    textClass: "text-type-consumable",
  },
  subscription: {
    label: "subscription",
    colorVar: "var(--type-subscription)",
    dotClass: "bg-type-subscription",
    textClass: "text-type-subscription",
  },
  durable: {
    label: "durable",
    colorVar: "var(--type-durable)",
    dotClass: "bg-type-durable",
    textClass: "text-type-durable",
  },
  obligation: {
    label: "obligation",
    colorVar: "var(--type-obligation)",
    dotClass: "bg-type-obligation",
    textClass: "text-type-obligation",
  },
};

export interface Category {
  id: string;
  name: string;
}

export const CATEGORIES: Category[] = [
  { id: "household", name: "Household" },
  { id: "health", name: "Health & care" },
  { id: "digital", name: "Digital" },
  { id: "home", name: "Home & tech" },
  { id: "finance", name: "Finance" },
  { id: "transport", name: "Transport" },
];

/* ----------------------------- date helpers ----------------------------- */

// Anchor "today" so the seeded data always reads sensibly.
export const TODAY = new Date(2026, 6, 2);

export function toISO(d: Date): string {
  const y = d.getFullYear();
  const m = `${d.getMonth() + 1}`.padStart(2, "0");
  const day = `${d.getDate()}`.padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function fromISO(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

export function sameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

export function addDays(d: Date, n: number): Date {
  const r = new Date(d);
  r.setDate(r.getDate() + n);
  return r;
}

export function addMonths(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth() + n, 1);
}

export function diffDays(a: Date, b: Date): number {
  const ms = startOfDay(a).getTime() - startOfDay(b).getTime();
  return Math.round(ms / 86400000);
}

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const MONTHS_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

export function monthName(i: number): string {
  return MONTHS[i];
}

export function monthShort(i: number): string {
  return MONTHS_SHORT[i];
}

// Mon–Sun week labels
export const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

// Returns the Monday on/before the given date.
export function startOfWeek(d: Date): Date {
  const day = (d.getDay() + 6) % 7; // 0 = Monday
  return addDays(startOfDay(d), -day);
}

// Builds the 6x7 grid (Mon-first) covering the month of `d`.
export function monthGrid(d: Date): Date[] {
  const first = new Date(d.getFullYear(), d.getMonth(), 1);
  const start = startOfWeek(first);
  return Array.from({ length: 42 }, (_, i) => addDays(start, i));
}

export function relativeLabel(iso: string): string {
  const n = diffDays(fromISO(iso), TODAY);
  if (n === 0) return "today";
  if (n === 1) return "tomorrow";
  if (n === -1) return "yesterday";
  if (n > 1 && n < 7) return `in ${n} days`;
  if (n >= 7 && n < 14) return "in 1 week";
  if (n >= 14) return `in ${Math.round(n / 7)} weeks`;
  if (n < -1) return `${Math.abs(n)} days ago`;
  return "";
}

export function shortDate(iso: string): string {
  const d = fromISO(iso);
  return `${monthShort(d.getMonth())} ${d.getDate()}`;
}

export function agoLabel(iso: string): string {
  const n = diffDays(TODAY, fromISO(iso));
  if (n === 0) return "today";
  if (n === 1) return "yesterday";
  return `${n} days ago`;
}

export function formatPrice(p?: number): string {
  if (p == null) return "";
  return `$${p.toFixed(2)}`;
}

// Normalizes an item's most recent price to a monthly figure so items with
// different cadences (a weekly coffee refill vs. an annual subscription) can
// be summed or compared on one scale.
export function monthlyEquivalent(item: Item): number {
  const price = item.history[0]?.price;
  if (price == null) return 0;
  return price * (30 / item.avgIntervalDays);
}

/* ------------------------------ seed data ------------------------------ */

function ev(
  id: string,
  daysFromToday: number,
  kind: EventKind,
  price?: number,
): HistoryEvent {
  return { id, date: toISO(addDays(TODAY, daysFromToday)), kind, price };
}

export const ITEMS: Item[] = [
  {
    id: "toothpaste",
    name: "Toothpaste",
    type: "consumable",
    category: "Health & care",
    avgIntervalDays: 32,
    lastLogged: toISO(addDays(TODAY, -20)),
    predictedNext: toISO(addDays(TODAY, 12)),
    notes: "Sensodyne, 100ml tube.",
    history: [
      ev("tp1", -20, "purchase", 5.49),
      ev("tp2", -53, "purchase", 5.49),
      ev("tp3", -84, "purchase", 4.99),
    ],
  },
  {
    id: "coffee-beans",
    name: "Coffee beans",
    type: "consumable",
    category: "Household",
    avgIntervalDays: 18,
    lastLogged: toISO(addDays(TODAY, -16)),
    predictedNext: toISO(addDays(TODAY, 2)),
    notes: "1kg bag, medium roast.",
    history: [
      ev("cb1", -16, "purchase", 22.0),
      ev("cb2", -35, "purchase", 22.0),
      ev("cb3", -52, "purchase", 20.5),
    ],
  },
  {
    id: "contact-lenses",
    name: "Contact lenses Pro Max",
    type: "consumable",
    category: "Health & care",
    avgIntervalDays: 30,
    lastLogged: toISO(addDays(TODAY, -30)),
    predictedNext: toISO(TODAY),
    history: [
      ev("cl1", -30, "replacement", 45.0),
      ev("cl2", -60, "replacement", 45.0),
    ],
  },
  {
    id: "netflix",
    name: "Netflix",
    type: "subscription",
    category: "Digital",
    avgIntervalDays: 30,
    lastLogged: toISO(addDays(TODAY, -23)),
    predictedNext: toISO(addDays(TODAY, 7)),
    notes: "Standard plan.",
    history: [
      ev("nf1", -23, "renewal", 15.49),
      ev("nf2", -53, "renewal", 15.49),
      ev("nf3", -83, "renewal", 15.49),
    ],
  },
  {
    id: "spotify",
    name: "Spotify",
    type: "subscription",
    category: "Digital",
    avgIntervalDays: 30,
    lastLogged: toISO(addDays(TODAY, -26)),
    predictedNext: toISO(addDays(TODAY, 4)),
    history: [
      ev("sp1", -26, "renewal", 10.99),
      ev("sp2", -56, "renewal", 10.99),
    ],
  },
  {
    id: "icloud",
    name: "iCloud+ storage",
    type: "subscription",
    category: "Digital",
    avgIntervalDays: 30,
    lastLogged: toISO(addDays(TODAY, -9)),
    predictedNext: toISO(addDays(TODAY, 21)),
    history: [ev("ic1", -9, "renewal", 2.99), ev("ic2", -39, "renewal", 2.99)],
  },
  {
    id: "water-filter",
    name: "Water filter",
    type: "durable",
    category: "Home & tech",
    avgIntervalDays: 90,
    lastLogged: toISO(addDays(TODAY, -78)),
    predictedNext: toISO(addDays(TODAY, 12)),
    notes: "Brita Maxtra cartridge.",
    history: [
      ev("wf1", -78, "replacement", 8.5),
      ev("wf2", -170, "replacement", 8.5),
    ],
  },
  {
    id: "air-filter",
    name: "AC air filter",
    type: "durable",
    category: "Home & tech",
    avgIntervalDays: 120,
    lastLogged: toISO(addDays(TODAY, -115)),
    predictedNext: toISO(addDays(TODAY, 5)),
    history: [ev("af1", -115, "replacement", 14.0)],
  },
  {
    id: "toothbrush-head",
    name: "Toothbrush head",
    type: "durable",
    category: "Health & care",
    avgIntervalDays: 90,
    lastLogged: toISO(addDays(TODAY, -62)),
    predictedNext: toISO(addDays(TODAY, 28)),
    history: [
      ev("th1", -62, "replacement", 9.0),
      ev("th2", -152, "replacement", 9.0),
    ],
  },
  {
    id: "rent",
    name: "Rent",
    type: "obligation",
    category: "Finance",
    avgIntervalDays: 30,
    lastLogged: toISO(addDays(TODAY, -29)),
    predictedNext: toISO(addDays(TODAY, 1)),
    notes: "Due on the 1st.",
    history: [ev("rt1", -29, "payment", 1850), ev("rt2", -59, "payment", 1850)],
  },
  {
    id: "car-insurance",
    name: "Car insurance",
    type: "obligation",
    category: "Transport",
    avgIntervalDays: 30,
    lastLogged: toISO(addDays(TODAY, -14)),
    predictedNext: toISO(addDays(TODAY, 16)),
    history: [ev("ci1", -14, "payment", 96.0), ev("ci2", -44, "payment", 96.0)],
  },
  {
    id: "gym",
    name: "Gym membership",
    type: "obligation",
    category: "Health & care",
    avgIntervalDays: 30,
    lastLogged: toISO(addDays(TODAY, -19)),
    predictedNext: toISO(addDays(TODAY, 11)),
    history: [ev("gm1", -19, "payment", 39.0), ev("gm2", -49, "payment", 39.0)],
  },
  {
    id: "dish-soap",
    name: "Dish soap",
    type: "consumable",
    category: "Household",
    avgIntervalDays: 40,
    lastLogged: toISO(addDays(TODAY, -38)),
    predictedNext: toISO(addDays(TODAY, 2)),
    history: [ev("ds1", -38, "purchase", 3.2)],
  },
  {
    id: "vitamins",
    name: "Vitamin D",
    type: "consumable",
    category: "Health & care",
    avgIntervalDays: 60,
    lastLogged: toISO(addDays(TODAY, -41)),
    predictedNext: toISO(addDays(TODAY, 19)),
    history: [ev("vd1", -41, "purchase", 12.0)],
  },
];

export const EVENT_LABELS: Record<EventKind, string> = {
  purchase: "Purchased",
  replacement: "Replaced",
  renewal: "Renewed",
  payment: "Paid",
};

export interface Occurrence {
  item: Item;
  kind: "predicted" | "logged";
  event?: HistoryEvent;
}

// All occurrences (predicted-next + logged history) that land on `date`.
export function occurrencesOn(items: Item[], date: Date): Occurrence[] {
  const out: Occurrence[] = [];
  for (const item of items) {
    if (sameDay(fromISO(item.predictedNext), date)) {
      out.push({ item, kind: "predicted" });
    }
    for (const e of item.history) {
      if (sameDay(fromISO(e.date), date)) {
        out.push({ item, kind: "logged", event: e });
      }
    }
  }
  return out;
}

// The next N upcoming predicted items, sorted by date (today onward).
export function upcoming(items: Item[], n: number): Item[] {
  return [...items]
    .filter((i) => diffDays(fromISO(i.predictedNext), TODAY) >= 0)
    .sort(
      (a, b) =>
        fromISO(a.predictedNext).getTime() - fromISO(b.predictedNext).getTime(),
    )
    .slice(0, n);
}

export function categoryCounts(items: Item[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const i of items) counts[i.category] = (counts[i.category] ?? 0) + 1;
  return counts;
}
