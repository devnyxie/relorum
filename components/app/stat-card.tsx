import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { GLASS } from "./glass";

const cardStyle = { "--card-spacing": "1.5rem" } as React.CSSProperties;

// The Expenses headline cards (Balance, Flexible, Spent this month) share
// one frame, so cards side by side line up: a fixed-height header row, the
// figures, and a footer pinned to the bottom - where a card's bar goes.
export function StatCard({
  label,
  accessory,
  footer,
  className,
  children,
}: {
  label: string;
  // Beside the label, e.g. a pill or a chevron.
  accessory?: React.ReactNode;
  footer?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <Card style={cardStyle} className={cn("h-full", GLASS, className)}>
      <CardContent className="flex flex-1 flex-col gap-1">
        <div className="flex h-6 items-center justify-between gap-2">
          <span className="text-caption2 font-semibold uppercase tracking-wide text-faint">{label}</span>
          {accessory}
        </div>
        {children}
        {footer && <div className="mt-auto pt-3">{footer}</div>}
      </CardContent>
    </Card>
  );
}

// A bar in a footer: centered in a row the height of a caption line, the
// same row whether or not text sits beside it.
export function StatBarRow({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("flex h-4 items-center gap-3", className)}>{children}</div>;
}
