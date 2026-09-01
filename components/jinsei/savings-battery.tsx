// A short, slim battery-style progress indicator for a capped savings
// goal - width proportional to reserve/target, filled with a gradient of
// the app's own accent color (--accent, see app/globals.css) rather than
// a separate palette, so it reads as part of the same visual system as
// everything else. color-mix(in oklab, ...) is this codebase's existing
// pattern for tinted fills (see detail-panel.tsx/items-view.tsx) - reused
// here for the gradient stops instead of introducing a new one.
export function SavingsBattery({ reserve, target }: { reserve: number; target: number }) {
  const percent = target > 0 ? Math.max(0, Math.min(100, (reserve / target) * 100)) : 0;
  return (
    <div className="flex shrink-0 items-center gap-[3px]" aria-hidden="true">
      <div className="relative h-2.5 w-14 overflow-hidden rounded-full border border-border bg-card">
        <div
          className="h-full rounded-full transition-[width] duration-300"
          style={{
            width: `${percent}%`,
            background:
              "linear-gradient(90deg, color-mix(in oklab, var(--accent) 45%, transparent), var(--accent))",
          }}
        />
      </div>
      <div className="h-1.5 w-[3px] rounded-r-sm bg-border" />
    </div>
  );
}
