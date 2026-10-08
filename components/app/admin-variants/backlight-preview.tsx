import { formatPrice } from "@/lib/domain";

export interface BacklightVariant {
  title: string;
  note: string;
  render: () => React.ReactNode;
}

export function BacklightPreview({
  title,
  note,
  children,
}: {
  title: string;
  note: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2">
      <div>
        <h3 className="text-callout font-medium text-foreground">{title}</h3>
        <p className="text-caption text-muted-foreground">{note}</p>
      </div>
      <div className="relative isolate h-56 overflow-hidden rounded-xl border border-border bg-background">
        {children}
        <div className="pointer-events-none relative flex h-full flex-col justify-between p-4">
          <span className="text-caption2 font-medium uppercase tracking-widest text-faint">
            Balance
          </span>
          <div className="flex flex-col gap-1">
            <span className="text-title1 font-semibold tabular-nums text-foreground">
              {formatPrice(4528.48, "PLN")}
            </span>
            <span className="text-caption text-muted-foreground">
              Spent this month {formatPrice(2140.2, "PLN")}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
