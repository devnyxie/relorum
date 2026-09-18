import { DynamicIcon } from "lucide-react/dynamic";
import { resolveItemIcon, resolveIconByKey } from "@/lib/icon-map";
import { TYPE_META, type Item } from "@/lib/domain";
import { customIconUrl } from "@/lib/items-api";
import { cn } from "@/lib/utils";
import { BrandIcon } from "./brand-icon";

const SIZES = {
  sm: { tile: "h-6 w-6 rounded-md", icon: 12 },
  md: { tile: "h-9 w-9 rounded-lg", icon: 16 },
  lg: { tile: "h-12 w-12 rounded-xl", icon: 20 },
  xl: { tile: "h-16 w-16 rounded-2xl", icon: 28 },
} as const;

// Accepts iconKey/customIconId as part of the same `item` object (rather
// than as separate top-level props) so every call site that already
// passes a real Item needs zero changes once Item carries these fields -
// only the two call sites building a synthetic {name, category, type}
// literal for a not-yet-tracked PaymentSeries preview are excluded, since
// those have no icon-override concept at all.
export function ItemIcon({
  item,
  size = "md",
  className,
}: {
  item: Pick<Item, "name" | "category" | "type" | "iconKey" | "customIconId">;
  size?: keyof typeof SIZES;
  className?: string;
}) {
  const dims = SIZES[size];
  const typeColor = TYPE_META[item.type].colorVar;

  if (item.customIconId) {
    return (
      <span
        className={cn(
          "flex shrink-0 items-center justify-center overflow-hidden",
          dims.tile,
          className,
        )}
        style={{ backgroundColor: "var(--card)" }}
      >
        <img src={customIconUrl(item.customIconId)} alt="" className="h-full w-full object-contain p-1" />
      </span>
    );
  }

  const resolved = (item.iconKey && resolveIconByKey(item.iconKey)) || resolveItemIcon(item);

  if (resolved.kind === "brand-svg") {
    return (
      <BrandIcon
        slug={resolved.slug}
        hasDarkVariant={resolved.hasDarkVariant}
        size={size}
        className={className}
      />
    );
  }

  return (
    <span
      className={cn(
        "flex shrink-0 items-center justify-center",
        dims.tile,
        className,
      )}
      style={{ backgroundColor: `color-mix(in oklab, ${typeColor} 16%, transparent)` }}
    >
      {resolved.kind === "lucide-dynamic" ? (
        <DynamicIcon name={resolved.name} size={dims.icon} style={{ color: typeColor }} />
      ) : (
        <resolved.Icon size={dims.icon} style={{ color: typeColor }} />
      )}
    </span>
  );
}
