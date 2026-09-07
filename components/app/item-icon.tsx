import { resolveItemIcon } from "@/lib/icon-map";
import { TYPE_META, type Item } from "@/lib/domain";
import { cn } from "@/lib/utils";

const SIZES = {
  sm: { tile: "h-6 w-6 rounded-md", icon: 12 },
  md: { tile: "h-9 w-9 rounded-lg", icon: 16 },
  lg: { tile: "h-12 w-12 rounded-xl", icon: 20 },
  xl: { tile: "h-16 w-16 rounded-2xl", icon: 28 },
} as const;

export function ItemIcon({
  item,
  size = "md",
  className,
}: {
  item: Pick<Item, "name" | "category" | "type">;
  size?: keyof typeof SIZES;
  className?: string;
}) {
  const resolved = resolveItemIcon(item);
  const dims = SIZES[size];
  const typeColor = TYPE_META[item.type].colorVar;
  const lowContrast = resolved.kind === "brand" && resolved.lowContrast;

  return (
    <span
      className={cn(
        "flex shrink-0 items-center justify-center",
        dims.tile,
        className,
      )}
      style={{
        backgroundColor:
          resolved.kind === "brand"
            ? lowContrast
              ? "var(--foreground)"
              : "var(--card)"
            : `color-mix(in oklab, ${typeColor} 16%, transparent)`,
      }}
    >
      {resolved.kind === "brand" ? (
        <resolved.Icon color="default" size={dims.icon} />
      ) : (
        <resolved.Icon size={dims.icon} style={{ color: typeColor }} />
      )}
    </span>
  );
}
