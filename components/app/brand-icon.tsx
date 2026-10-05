import { cn } from "@/lib/utils";

const SIZES = {
  xs: { tile: "h-5 w-5 rounded", icon: "h-3 w-3" },
  sm: { tile: "h-6 w-6 rounded-md", icon: "h-3 w-3" },
  md: { tile: "h-9 w-9 rounded-lg", icon: "h-4 w-4" },
  lg: { tile: "h-12 w-12 rounded-xl", icon: "h-5 w-5" },
  xl: { tile: "h-16 w-16 rounded-2xl", icon: "h-7 w-7" },
} as const;

// Renders a single vendored brand logo (public/icons/<slug>/, see
// scripts/pull-icons.sh) - real file, real fixed color, no npm icon
// component. `hasDarkVariant` (from lib/icon-map.ts's
// resolveItemIcon/resolveIconByKey, sourced from the generated
// lib/generated/icon-render-hints.json manifest) picks the variant drawn
// for this app's dark card when the brand has one; there's no fallback
// light-chip background for brands without one, so a very dark logo can
// be genuinely hard to see - a deliberate choice to keep every tile's
// background uniform rather than scatter light chips through the grid.
export function BrandIcon({
  slug,
  hasDarkVariant,
  size = "md",
  className,
}: {
  slug: string;
  hasDarkVariant: boolean;
  size?: keyof typeof SIZES;
  className?: string;
}) {
  const dims = SIZES[size];
  const src = `/icons/${slug}/${hasDarkVariant ? "dark" : "default"}.svg`;

  return (
    <span
      className={cn("flex shrink-0 items-center justify-center overflow-hidden", dims.tile, className)}
      style={{ backgroundColor: "var(--card)" }}
    >
      <img src={src} alt="" className={cn("object-contain", dims.icon)} />
    </span>
  );
}
