"use client";

import { type Item, formatPrice } from "@/lib/domain";
import { itemPhotos } from "@/lib/items-api";
import { cn } from "@/lib/utils";
import { ColorWash } from "./color-wash";
import { DueChip } from "./due-chip";
import { itemColor, ItemIcon } from "./item-icon";
import { ItemLink } from "./item-link";
import { ToCheckBadge } from "./item-list";
import { PhotoFill } from "./photo-fill";

// The gallery's counterpart of ItemRow: the photo, or the logo on its own
// colour, with the name, price and due chip under it. Every tile is the same
// size, so due order reads straight across even when most are logos.
export function ItemCard({ item, selected }: { item: Item; selected?: boolean }) {
  const ended = item.lifecycle === "ended";
  return (
    <li className="min-w-0">
      <ItemLink
        itemId={item.id}
        className="flex flex-col gap-2 rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
      >
        <div
          className={cn(
            "relative flex aspect-[4/3] items-center justify-center overflow-hidden rounded-2xl ring-1 ring-foreground/8",
            ended && "opacity-50 grayscale",
            selected && "ring-2 ring-accent",
          )}
        >
          {item.photo ? (
            <PhotoFill src={itemPhotos.url(item.id, item.photo, "small")} photo={item.photo} className="absolute inset-0" />
          ) : (
            <>
              <ColorWash color={itemColor(item)} />
              <span className="relative rounded-xl bg-card">
                <ItemIcon item={item} size="lg" />
              </span>
            </>
          )}
        </div>
        <div className="flex flex-col gap-1 px-0.5">
          <span className="flex min-w-0 items-center gap-2">
            <span className={cn("truncate text-footnote font-medium", ended ? "text-muted-foreground" : "text-foreground")}>{item.name}</span>
            <ToCheckBadge item={item} />
          </span>
          <span className="flex min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-1">
            {item.price != null && (
              <span className={cn("truncate text-caption tabular-nums text-muted-foreground", ended && "line-through decoration-faint")}>
                {formatPrice(item.price, item.currency)}
              </span>
            )}
            <DueChip item={item} />
          </span>
        </div>
      </ItemLink>
    </li>
  );
}
