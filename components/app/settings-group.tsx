import { cn } from "@/lib/utils";

// A titled group of rows separated by hairlines, with an optional footer
// line. No fill of its own - each control inside carries its own field fill.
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
      {title && <h3 className="text-footnote font-medium text-muted-foreground">{title}</h3>}
      <div className="flex flex-col divide-y divide-border/60">{children}</div>
      {footer && (
        <p
          className={cn(
            "text-caption leading-relaxed",
            footerTone === "warning" ? "text-destructive" : "text-muted-foreground",
          )}
        >
          {footer}
        </p>
      )}
    </section>
  );
}

export function SettingsNote({ children }: { children: React.ReactNode }) {
  return <p className="py-2.5 text-caption leading-relaxed text-muted-foreground">{children}</p>;
}
