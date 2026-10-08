import { cn } from "@/lib/utils";

const SIZES = {
  xs: { tile: "h-5 w-5 rounded", icon: "h-3 w-3" },
  sm: { tile: "h-6 w-6 rounded-md", icon: "h-3 w-3" },
  md: { tile: "h-9 w-9 rounded-lg", icon: "h-4 w-4" },
  lg: { tile: "h-12 w-12 rounded-xl", icon: "h-5 w-5" },
  xl: { tile: "h-16 w-16 rounded-2xl", icon: "h-7 w-7" },
} as const;

// A vendored brand logo; `src` comes from lib/icon-map.ts, which already
// picked the variant that reads on the dark card.
export function BrandIcon({
  src,
  size = "md",
  className,
}: {
  src: string;
  size?: keyof typeof SIZES;
  className?: string;
}) {
  const dims = SIZES[size];

  return (
    <span
      className={cn("flex shrink-0 items-center justify-center overflow-hidden", dims.tile, className)}
      style={{ backgroundColor: "var(--card)" }}
    >
      <img src={src} alt="" className={cn("object-contain", dims.icon)} />
    </span>
  );
}
