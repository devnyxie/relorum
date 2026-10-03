import { cn } from "@/lib/utils";

// iOS Settings-style inset group: a small uppercase title, rows on one
// rounded surface separated by hairlines, and an optional footer line.
// Shared by the goal, new-goal and item sheets so they read as one family.
export function SettingsGroup({
  title,
  footer,
  footerTone = "muted",
  children,
}: {
  title?: string;
  footer?: React.ReactNode;
  footerTone?: "muted" | "warning";
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-2">
      {title && <h3 className="px-1 text-caption font-medium uppercase tracking-wide text-faint">{title}</h3>}
      <div className="flex flex-col divide-y divide-border/60 rounded-xl bg-muted/40">{children}</div>
      {footer && (
        <p
          className={cn(
            "px-1 text-caption leading-relaxed",
            footerTone === "warning" ? "text-destructive" : "text-muted-foreground",
          )}
        >
          {footer}
        </p>
      )}
    </section>
  );
}

// Label on the left, value on the right.
export function SettingsRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-12 items-center justify-between gap-4 px-4 py-2.5 text-subhead">
      <span className="shrink-0 text-muted-foreground">{label}</span>
      <div className="min-w-0 text-right text-foreground">{children}</div>
    </div>
  );
}

export function SettingsNote({ children }: { children: React.ReactNode }) {
  return <p className="px-4 py-2.5 text-caption leading-relaxed text-muted-foreground">{children}</p>;
}
