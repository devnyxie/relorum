import { cn } from "@/lib/utils";

const tone = (color: string, lightness: number, maxChroma: number) => `oklch(from ${color} ${lightness} min(c, ${maxChroma}) h)`;

// One colour from the corner into the dark. Lightness is fixed and chroma
// capped, so a neon green logo is as quiet as a navy one.
const wash = (color: string) =>
  `radial-gradient(130% 150% at 0% 0%, ${tone(color, 0.54, 0.16)} 0%, ${tone(color, 0.33, 0.11)} 45%, var(--card) 100%)`;

// Keeps the wash from banding.
const GRAIN = `url("data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160"><filter id="n"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" stitchTiles="stitch"/><feColorMatrix type="saturate" values="0"/></filter><rect width="160" height="160" filter="url(#n)"/></svg>',
)}")`;

// What stands in for a missing photo: a detail's cover, an item's tile.
export function ColorWash({ color, className }: { color: string; className?: string }) {
  return (
    <div className={cn("absolute inset-0", className)} style={{ background: wash(color) }}>
      <div className="size-full opacity-35 mix-blend-overlay" style={{ backgroundImage: GRAIN }} />
    </div>
  );
}
