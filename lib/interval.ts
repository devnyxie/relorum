// Intervals are stored as whole days; people think in weeks, months and years.
// A measured 31-day gap is still "monthly".

export type IntervalUnit = "days" | "weeks" | "months";

export const UNIT_DAYS: Record<IntervalUnit, number> = { days: 1, weeks: 7, months: 30 };

export const CADENCE_PRESETS: { value: string; label: string; days: number; min: number; max: number }[] = [
  { value: "weekly", label: "Weekly", days: 7, min: 6, max: 8 },
  { value: "monthly", label: "Monthly", days: 30, min: 28, max: 32 },
  { value: "quarterly", label: "Every 3 months", days: 91, min: 88, max: 93 },
  { value: "semiannual", label: "Every 6 months", days: 182, min: 178, max: 186 },
  { value: "yearly", label: "Yearly", days: 365, min: 360, max: 370 },
];

export function presetForDays(days: number) {
  return CADENCE_PRESETS.find((p) => days >= p.min && days <= p.max) ?? null;
}

const MONTH = 30.44;

// Presets are calendar cadences: a monthly bill is paid 12 times a year,
// not 365/30. Anything else is measured in days.
const PER_MONTH: Record<string, number> = { weekly: 52 / 12, monthly: 1, quarterly: 1 / 3, semiannual: 1 / 6, yearly: 1 / 12 };

export function timesPerMonth(days: number): number {
  const preset = presetForDays(days);
  return preset ? PER_MONTH[preset.value] : MONTH / Math.max(1, days);
}

function wholeMonths(days: number): number | null {
  const months = Math.round(days / MONTH);
  return months >= 2 && Math.abs(days - months * MONTH) <= 3 ? months : null;
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

export function formatInterval(days: number): string {
  const preset = presetForDays(days);
  if (preset) return preset.label;
  if (days === 1) return "Daily";
  if (days % 7 === 0 && days <= 42) return `Every ${days / 7} weeks`;
  const months = days >= 45 ? wholeMonths(days) : null;
  if (months) return `Every ${months} months`;
  return `Every ${plural(days, "day")}`;
}

// "2–4 weeks", "25–35 days": one unit for both ends, the coarsest that fits.
const PRESET_UNITS: Record<string, string> = {
  weekly: "wk",
  monthly: "mo",
  quarterly: "3 mo",
  semiannual: "6 mo",
  yearly: "yr",
};

// The unit after a price: "zł 49.99 / mo".
export function priceUnit(days: number): string {
  const preset = presetForDays(days);
  if (preset) return PRESET_UNITS[preset.value];
  if (days % 7 === 0 && days <= 42) return `${days / 7} wk`;
  const months = days >= 45 ? wholeMonths(days) : null;
  if (months) return `${months} mo`;
  return plural(days, "day");
}

export function formatIntervalRange(min: number, max: number): string {
  const range = (a: number, b: number, word: string) => `${a}–${plural(b, word)}`;
  if (min % 7 === 0 && max % 7 === 0) return range(min / 7, max / 7, "week");
  const a = wholeMonths(min);
  const b = wholeMonths(max);
  if (a && b) return range(a, b, "month");
  return range(min, max, "day");
}

// The unit a stored day count reads most naturally in, for editing.
export function bestUnit(days: number): IntervalUnit {
  if (days >= 60 && days % 30 === 0) return "months";
  if (days >= 14 && days % 7 === 0) return "weeks";
  return "days";
}

// The largest unit both ends of a range are whole numbers of, so a range
// never shows as "10.7 to 15 weeks".
export function bestRangeUnit(min: number, max: number): IntervalUnit {
  const whole = (unit: IntervalUnit) => min % UNIT_DAYS[unit] === 0 && max % UNIT_DAYS[unit] === 0;
  if (max >= 60 && whole("months")) return "months";
  if (max >= 14 && whole("weeks")) return "weeks";
  return "days";
}

export function daysToUnit(days: number, unit: IntervalUnit): number {
  return days / UNIT_DAYS[unit];
}

export function unitToDays(count: number, unit: IntervalUnit): number {
  return Math.round(count * UNIT_DAYS[unit]);
}
