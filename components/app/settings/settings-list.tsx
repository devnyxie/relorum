import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

// A settings page's unit: a heading over one card - the app's own card
// surface - holding the section's rows. Every direct child is a padded row.
export function SettingsSection({
  id,
  title,
  description,
  action,
  footer,
  children,
}: {
  // An anchor other pages link to.
  id?: string;
  title?: string;
  description?: React.ReactNode;
  // A compact control at the heading's end (e.g. "Add bank").
  action?: React.ReactNode;
  footer?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className="flex scroll-mt-20 flex-col gap-2.5">
      {(title || description || action) && (
        <div className="flex items-end justify-between gap-4 px-1">
          <div className="flex min-w-0 flex-col gap-0.5">
            {title && <h2 className="text-callout font-medium text-foreground">{title}</h2>}
            {description && <p className="max-w-prose text-footnote text-muted-foreground">{description}</p>}
          </div>
          {action && <div className="flex shrink-0 items-center gap-1">{action}</div>}
        </div>
      )}
      <div className="@container flex flex-col divide-y divide-border/60 overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10 *:px-5 *:py-4">
        {children}
      </div>
      {footer && <p className="max-w-prose px-1 text-caption leading-relaxed text-muted-foreground">{footer}</p>}
    </section>
  );
}

// One row: what it is on the left, its value or control on the right,
// stacking when its card is narrow (a phone, or an inspector rail).
export function SettingsRow({
  leading,
  label,
  description,
  children,
  className,
}: {
  leading?: React.ReactNode;
  label: React.ReactNode;
  description?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col gap-2 @sm:flex-row @sm:items-center @sm:justify-between @sm:gap-6", className)}>
      <div className="flex min-w-0 items-center gap-3">
        {leading}
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="text-footnote text-foreground">{label}</span>
          {description && <span className="text-caption text-muted-foreground">{description}</span>}
        </div>
      </div>
      {children && <div className="flex shrink-0 items-center gap-2">{children}</div>}
    </div>
  );
}

// A row holding the place of rows still loading.
export function SettingsLoading() {
  return (
    <div className="flex items-center gap-2 text-footnote text-muted-foreground">
      <Loader2 className="size-3.5 animate-spin" />
      Loading…
    </div>
  );
}
