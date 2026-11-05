import type { IncomeSource, IncomeSourceInput, PaySchedule, WeekendRule } from "./income-api";
import { ordinal } from "./goal-pace";

// The choices a person picks from, in the order they're offered. Weekly
// and fortnightly are both "every_days" underneath.
export type ScheduleChoice = "monthly" | "last_working_day" | "fortnightly" | "weekly" | "irregular";

export const SCHEDULE_CHOICES: { value: ScheduleChoice; label: string }[] = [
  { value: "monthly", label: "Same day every month" },
  { value: "last_working_day", label: "Last working day of the month" },
  { value: "fortnightly", label: "Every two weeks" },
  { value: "weekly", label: "Every week" },
  { value: "irregular", label: "No regular payday" },
];

export const WEEKEND_CHOICES: { value: WeekendRule; label: string }[] = [
  { value: "friday_before", label: "Friday before" },
  { value: "stays", label: "Same day" },
  { value: "monday_after", label: "Monday after" },
];

export const PAY_DAYS = Array.from({ length: 31 }, (_, i) => i + 1);

export function choiceOf(s: Pick<IncomeSource, "schedule" | "every_days">): ScheduleChoice {
  if (s.schedule === "every_days") return s.every_days === 7 ? "weekly" : "fortnightly";
  return s.schedule as Exclude<PaySchedule, "every_days">;
}

const todayISO = () => new Date().toLocaleDateString("en-CA");

// s switched to choice, keeping what still applies: the day of month, or
// the payday a weekly rhythm counts from.
export function withChoice<T extends IncomeSourceInput>(s: T, choice: ScheduleChoice): T {
  switch (choice) {
    case "monthly":
      return { ...s, schedule: "monthly", day_of_month: s.day_of_month ?? new Date().getDate(), every_days: null, anchor_date: null };
    case "weekly":
    case "fortnightly":
      return {
        ...s,
        schedule: "every_days",
        every_days: choice === "weekly" ? 7 : 14,
        anchor_date: s.anchor_date ?? todayISO(),
        day_of_month: null,
      };
    default:
      return { ...s, schedule: choice, day_of_month: null, every_days: null, anchor_date: null };
  }
}

// "On the 28th, the Friday before when that's a weekend".
export function describeSchedule(s: Pick<IncomeSource, "schedule" | "day_of_month" | "every_days" | "weekend_rule">): string {
  const weekend =
    s.weekend_rule === "friday_before"
      ? ", the Friday before when that's a weekend"
      : s.weekend_rule === "monday_after"
        ? ", the Monday after when that's a weekend"
        : "";
  switch (s.schedule) {
    case "monthly":
      return `On the ${ordinal(s.day_of_month ?? 1)} of every month${weekend}`;
    case "last_working_day":
      return "On the last working day of the month";
    case "every_days":
      return `${s.every_days === 7 ? "Every week" : s.every_days === 14 ? "Every two weeks" : `Every ${s.every_days} days`}${weekend}`;
    default:
      return "No regular payday";
  }
}
