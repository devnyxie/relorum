import { Target } from "lucide-react";
import { resolveIconByKey, type ResolvedIcon } from "@/lib/icon-map";
import { IconTile, type IconSize } from "./item-icon";

const DEFAULT_GOAL_ICON: ResolvedIcon = { kind: "generic", Icon: Target };

// Same IconPickerModal, same IconTile as items (see item-icon.tsx) - a
// goal just has no name/category/type to auto-derive an icon from the way
// ItemIcon's resolveItemIcon fallback does, so an unset iconKey/
// customIconId renders one fixed default (Target) instead of a
// resolution chain. Tiles are neutral: the goals color belongs to what
// shows goal money (bars, the "in goals" pill), not to every icon.
export function GoalIcon({
  iconKey,
  customIconId,
  size = "md",
  className,
  bare,
}: {
  iconKey?: string;
  customIconId?: string;
  size?: IconSize;
  className?: string;
  bare?: boolean;
}) {
  if (customIconId) {
    return (
      <IconTile customIconId={customIconId} size={size} className={className} bare={bare} />
    );
  }
  const resolved = (iconKey && resolveIconByKey(iconKey)) || DEFAULT_GOAL_ICON;
  return <IconTile resolved={resolved} size={size} className={className} bare={bare} />;
}
