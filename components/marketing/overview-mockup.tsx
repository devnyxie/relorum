import { Clock, ChevronDown, LayoutGrid, List as ListIcon } from "lucide-react";
import { cn } from "@/lib/utils";

// Static recreation of the in-app Overview page (list density) — the core
// content only, no outer frame. Each hero variant wraps this in its own
// chrome (browser window, plain card, etc.) so the list/masthead/donut
// markup isn't duplicated per variant. Nothing here is wired to real data or
// interactive - it's presentation only, so every control-looking element is
// inert and the whole block is aria-hidden with a plain-text alternative.
type Row = {
  name: string;
  type: "consumable" | "subscription" | "durable" | "obligation";
  category: string;
  due: string;
  soon?: boolean;
};

const TYPE_COLOR: Record<Row["type"], string> = {
  consumable: "var(--type-consumable)",
  subscription: "var(--type-subscription)",
  durable: "var(--type-durable)",
  obligation: "var(--type-obligation)",
};

const ROWS: Row[] = [
  { name: "Coffee beans", type: "consumable", category: "Household", due: "today", soon: true },
  { name: "Gym membership", type: "obligation", category: "Health & care", due: "tomorrow", soon: true },
  { name: "Toothpaste", type: "consumable", category: "Health & care", due: "in 4 days" },
  { name: "Netflix", type: "subscription", category: "Digital", due: "in 12 days" },
  { name: "Rent", type: "obligation", category: "Finance", due: "in 3 weeks" },
  { name: "Water filter", type: "durable", category: "Home & tech", due: "in 3 weeks" },
];

const TYPE_COUNTS: { type: Row["type"]; label: string; count: number }[] = [
  { type: "subscription", label: "Subscription", count: 1 },
  { type: "consumable", label: "Consumable", count: 2 },
  { type: "durable", label: "Durable", count: 1 },
  { type: "obligation", label: "Obligation", count: 2 },
];

const CADENCE_COUNTS: { label: string; count: number; colorVar: string }[] = [
  { label: "Monthly", count: 4, colorVar: "var(--primary)" },
  { label: "Seasonal", count: 2, colorVar: "var(--border-strong)" },
];

const DONUT_GRADIENT = `conic-gradient(from 0deg, var(--type-subscription) 0% 16.7%, var(--type-consumable) 16.7% 50%, var(--type-durable) 50% 66.7%, var(--type-obligation) 66.7% 100%)`;
const CADENCE_GRADIENT = `conic-gradient(from 0deg, var(--primary) 0% 66.7%, var(--border-strong) 66.7% 100%)`;

export function OverviewMockup({
  className,
  compact = false,
}: {
  className?: string;
  /** Tighter padding/type for smaller framings (e.g. the grid-bento variant's side card). */
  compact?: boolean;
}) {
  return (
    <div
      aria-hidden="true"
      className={cn("select-none text-foreground", className)}
    >
      <div
        className={cn(
          "flex items-center justify-between gap-3 border-b border-border",
          compact ? "px-4 py-2.5" : "px-5 py-3.5 sm:px-7 sm:py-4",
        )}
      >
        <span
          className={cn(
            "font-medium tracking-tight",
            compact ? "text-caption" : "text-subhead sm:text-body",
          )}
        >
          Good evening, Alex
        </span>
        <span className="flex items-center gap-2">
          <span className="flex items-center rounded-full border border-border p-0.5">
            <span className="rounded-full p-1 text-muted-foreground">
              <LayoutGrid className="h-3 w-3" />
            </span>
            <span className="rounded-full bg-card p-1 text-foreground">
              <ListIcon className="h-3 w-3" />
            </span>
          </span>
          {!compact && (
            <span className="hidden items-center gap-1 rounded-full border border-border px-2.5 py-1 text-caption2 text-muted-foreground sm:flex">
              Next predicted date
              <ChevronDown className="h-3 w-3 text-faint" />
            </span>
          )}
        </span>
      </div>

      <div className={cn("flex flex-col gap-4", compact ? "p-4" : "p-5 sm:p-7")}>
        <div className="relative overflow-hidden rounded-xl border border-border-strong bg-raised/40 p-5">
          <div className="pointer-events-none absolute -top-16 left-6 h-40 w-40 rounded-full bg-accent/10 blur-3xl" />
          <div className="relative flex flex-wrap items-end justify-between gap-3">
            <div>
              <span className="text-caption2 uppercase tracking-wide text-faint">
                Monthly recurring
              </span>
              <div
                className={cn(
                  "mt-1 font-semibold leading-none tabular-nums",
                  compact ? "text-title2" : "text-display sm:text-hero",
                )}
              >
                $1,976.24
              </div>
            </div>
            <span className="flex items-center gap-1.5 rounded-full border border-border bg-background/60 px-2.5 py-1 text-caption2 text-muted-foreground">
              <Clock className="h-3 w-3 text-accent" />
              3 due this week
            </span>
          </div>

          <svg
            viewBox="0 0 240 44"
            className="pointer-events-none mt-4 h-9 w-full"
            fill="none"
            preserveAspectRatio="none"
          >
            <path
              d="M4 34C24 30 40 32 56 26C72 20 84 30 100 24C116 18 132 26 148 20C164 14 180 22 196 14C212 6 224 10 236 4"
              stroke="var(--primary)"
              strokeWidth="2"
              strokeLinecap="round"
              opacity="0.85"
            />
          </svg>
        </div>

        <div className={cn("grid grid-cols-1 gap-4", !compact && "lg:grid-cols-[1.4fr_1fr]")}>
          <div className="rounded-xl border border-border">
            <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
              <span className="text-caption2 font-medium uppercase tracking-widest text-faint">
                Items
              </span>
              <span className="text-caption2 tabular-nums text-faint">{ROWS.length}</span>
            </div>
            <ul>
              {(compact ? ROWS.slice(0, 4) : ROWS).map((row, i, arr) => (
                <li
                  key={row.name}
                  className="flex items-center gap-3 border-l-2 px-4 py-2.5"
                  style={{
                    borderLeftColor: TYPE_COLOR[row.type],
                    borderBottom: i !== arr.length - 1 ? "1px solid var(--border)" : undefined,
                  }}
                >
                  <span
                    className="size-1.5 shrink-0 rounded-full"
                    style={{ backgroundColor: TYPE_COLOR[row.type] }}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-footnote">{row.name}</span>
                    <span className="block truncate text-caption2 text-muted-foreground">
                      {row.category}
                    </span>
                  </span>
                  <span
                    className="shrink-0 text-caption2 tabular-nums"
                    style={{
                      color: row.soon ? "var(--accent)" : "var(--muted-foreground)",
                    }}
                  >
                    {row.due}
                  </span>
                  {!compact && (
                    <span className="hidden shrink-0 rounded-md border border-border px-2 py-0.5 text-caption2 text-muted-foreground sm:inline-block">
                      Log
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </div>

          {!compact && (
            <div className="flex flex-col gap-4">
              <div className="rounded-xl border border-border p-4">
                <span className="text-caption2 font-medium uppercase tracking-widest text-faint">
                  By type
                </span>
                <div className="mt-4 flex items-center gap-5">
                  <div
                    className="relative size-20 shrink-0 rounded-full"
                    style={{ background: DONUT_GRADIENT }}
                  >
                    <div className="absolute inset-[7px] flex items-center justify-center rounded-full bg-card">
                      <span className="text-subhead font-semibold tabular-nums">6</span>
                    </div>
                  </div>
                  <ul className="flex flex-col gap-1.5">
                    {TYPE_COUNTS.map((t) => (
                      <li key={t.type} className="flex items-center gap-1.5 text-caption2">
                        <span
                          className="size-1.5 shrink-0 rounded-full"
                          style={{ backgroundColor: TYPE_COLOR[t.type] }}
                        />
                        <span className="text-muted-foreground">{t.label}</span>
                        <span className="ml-auto tabular-nums text-faint">{t.count}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              {/* Fills the space the grid already reserves for this column
                  to match the taller Items list — a single "By type" card
                  left it empty below the legend. */}
              <div className="rounded-xl border border-border p-4">
                <span className="text-caption2 font-medium uppercase tracking-widest text-faint">
                  By cadence
                </span>
                <div className="mt-4 flex items-center gap-5">
                  <div
                    className="relative size-20 shrink-0 rounded-full"
                    style={{ background: CADENCE_GRADIENT }}
                  >
                    <div className="absolute inset-[7px] flex items-center justify-center rounded-full bg-card">
                      <span className="text-subhead font-semibold tabular-nums">6</span>
                    </div>
                  </div>
                  <ul className="flex flex-col gap-1.5">
                    {CADENCE_COUNTS.map((c) => (
                      <li key={c.label} className="flex items-center gap-1.5 text-caption2">
                        <span
                          className="size-1.5 shrink-0 rounded-full"
                          style={{ backgroundColor: c.colorVar }}
                        />
                        <span className="text-muted-foreground">{c.label}</span>
                        <span className="ml-auto tabular-nums text-faint">{c.count}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      <p className="sr-only">
        The Relorum overview page: this month&apos;s recurring total, what&apos;s due
        next for each item, and a breakdown by type.
      </p>
    </div>
  );
}
