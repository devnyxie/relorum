import type { BrandIconEntry } from "@/lib/brand-icons-data";
import { cn } from "@/lib/utils";

const SIZES = {
  sm: { tile: "h-6 w-6 rounded-md", icon: 12 },
  md: { tile: "h-9 w-9 rounded-lg", icon: 16 },
  lg: { tile: "h-12 w-12 rounded-xl", icon: 20 },
  xl: { tile: "h-16 w-16 rounded-2xl", icon: 28 },
} as const;

// Renders a vendored brand logo directly from its own data (lib/brand-
// icons-data.ts) - real hex fill, inline SVG, no npm wrapper component.
// Same light-chip-on-low-contrast treatment as ItemIcon, except
// `lowContrast` here is computed from the real hex (see that file's
// header) instead of a hand-set flag.
export function BrandIcon({
  entry,
  size = "md",
  className,
}: {
  entry: BrandIconEntry;
  size?: keyof typeof SIZES;
  className?: string;
}) {
  const dims = SIZES[size];
  return (
    <span
      className={cn("flex shrink-0 items-center justify-center", dims.tile, className)}
      style={{ backgroundColor: entry.lowContrast ? "var(--foreground)" : "var(--card)" }}
    >
      <svg viewBox="0 0 24 24" width={dims.icon} height={dims.icon} fill={entry.hex} aria-hidden>
        <path d={entry.path} />
      </svg>
    </span>
  );
}
