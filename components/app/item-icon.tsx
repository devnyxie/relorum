import { DynamicIcon } from "lucide-react/dynamic";
import { resolveItemIcon, resolveIconByKey, type ResolvedIcon } from "@/lib/icon-map";
import { TYPE_META, type Item } from "@/lib/domain";
import { customIconUrl } from "@/lib/items-api";
import { cn } from "@/lib/utils";
import { BrandIcon } from "./brand-icon";

export const ICON_TILE_SIZES = {
  xs: { tile: "h-5 w-5 rounded", icon: 11, emoji: "text-caption2" },
  sm: { tile: "h-6 w-6 rounded-md", icon: 12, emoji: "text-footnote" },
  md: { tile: "h-9 w-9 rounded-lg", icon: 16, emoji: "text-headline" },
  lg: { tile: "h-12 w-12 rounded-xl", icon: 20, emoji: "text-title2" },
  xl: { tile: "h-16 w-16 rounded-2xl", icon: 28, emoji: "text-display" },
} as const;
export type IconSize = keyof typeof ICON_TILE_SIZES;

// The one place a ResolvedIcon (or a custom upload) actually becomes
// pixels - shared by ItemIcon below and WishIcon (wishlist/wish-parts.tsx), which is
// the point: items and wishes pick icons through the exact same
// IconPickerModal and render the result through this exact same tile, not
// two look-alike implementations. `tint` is the color the tile's
// background wash and any monochrome icon draw in - ItemIcon derives it
// from the item's type (TYPE_META). Without one (wishes, which have no type
// to tint by) the tile is neutral: a soft wash and the icon in the text
// color, like a brand logo's.
export function IconTile({
  customIconId,
  resolved,
  tint,
  size = "md",
  className,
  bare = false,
}: {
  customIconId?: string;
  resolved?: ResolvedIcon;
  tint?: string;
  size?: IconSize;
  className?: string;
  // Skips the tinted background wash, matching how a brand-svg icon
  // already renders with none - for a spot (the icon-picker trigger
  // button) that already has its own bordered/bg-card frame, so the icon
  // itself shouldn't add a second background inside it.
  bare?: boolean;
}) {
  const dims = ICON_TILE_SIZES[size];

  if (customIconId) {
    return (
      <span
        className={cn(
          "flex shrink-0 items-center justify-center overflow-hidden",
          dims.tile,
          className,
        )}
        style={{ backgroundColor: "var(--card)" }}
      >
        <img src={customIconUrl(customIconId)} alt="" className="h-full w-full object-contain p-1" />
      </span>
    );
  }

  if (!resolved) return null;
  const wash = tint ? `color-mix(in oklab, ${tint} 16%, transparent)` : "color-mix(in oklab, var(--foreground) 8%, transparent)";
  const ink = tint ?? "var(--foreground)";

  if (resolved.kind === "brand-svg") {
    return (
      <BrandIcon src={resolved.src} size={size} className={className} />
    );
  }

  return (
    <span
      className={cn("flex shrink-0 items-center justify-center", dims.tile, className)}
      style={bare ? undefined : { backgroundColor: wash }}
    >
      {resolved.kind === "emoji" ? (
        <span className={cn("leading-none", dims.emoji)}>{resolved.emoji}</span>
      ) : resolved.kind === "lucide-dynamic" ? (
        <DynamicIcon name={resolved.name} size={dims.icon} style={{ color: ink }} />
      ) : (
        <resolved.Icon size={dims.icon} style={{ color: ink }} />
      )}
    </span>
  );
}

type IconItem = Pick<Item, "name" | "type" | "iconKey" | "customIconId">;

const resolvedIcon = (item: IconItem) => (item.iconKey && resolveIconByKey(item.iconKey)) || resolveItemIcon(item);

// The item's own colour: its logo's, or its type's.
export function itemColor(item: IconItem): string {
  const icon = item.customIconId ? null : resolvedIcon(item);
  return (icon?.kind === "brand-svg" && icon.color) || TYPE_META[item.type].colorVar;
}

// Accepts iconKey/customIconId as part of the same `item` object (rather
// than as separate top-level props) so every call site that already
// passes a real Item needs zero changes once Item carries these fields -
// only the call sites building a synthetic {name, type}
// literal for a not-yet-tracked PaymentSeries preview are excluded, since
// those have no icon-override concept at all.
export function ItemIcon({
  item,
  size = "md",
  className,
}: {
  item: IconItem;
  size?: IconSize;
  className?: string;
}) {
  const typeColor = TYPE_META[item.type].colorVar;

  if (item.customIconId) {
    return <IconTile customIconId={item.customIconId} tint={typeColor} size={size} className={className} />;
  }

  return <IconTile resolved={resolvedIcon(item)} tint={typeColor} size={size} className={className} />;
}
