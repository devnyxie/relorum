"use client";

import { Gift, Hourglass } from "lucide-react";
import { resolveIconByKey, type ResolvedIcon } from "@/lib/icon-map";
import { cn } from "@/lib/utils";
import type { WishIdea } from "@/lib/wish-ideas";
import { wishName, wishPhotos, type Wish } from "@/lib/wishes-api";
import { IconTile, type IconSize } from "../item-icon";
import { photoAspect, PhotoFill } from "../photo-fill";

// How a wish looks: its icon everywhere small, its photo where there's room.

const DEFAULT_WISH_ICON: ResolvedIcon = { kind: "generic", Icon: Gift };

export function WishIcon({
  wish,
  size = "md",
  className,
  bare,
}: {
  wish: Pick<Wish, "iconKey" | "customIconId">;
  size?: IconSize;
  className?: string;
  bare?: boolean;
}) {
  if (wish.customIconId) return <IconTile customIconId={wish.customIconId} size={size} className={className} bare={bare} />;
  const resolved = (wish.iconKey && resolveIconByKey(wish.iconKey)) || DEFAULT_WISH_ICON;
  return <IconTile resolved={resolved} size={size} className={className} bare={bare} />;
}

export type PictureWish = Pick<Wish, "id" | "photo" | "iconKey" | "customIconId">;

const WASHES = ["#5f8796", "#b0775a", "#6a5d8f", "#3f8a7d", "#8a6d3b", "#7d5a78", "#4f6f9a", "#7a8450"];

// A wish without a photo still gets a colour of its own: its logo's, or one
// that's stable per wish.
export function washColor({ id, iconKey, customIconId }: Pick<Wish, "id" | "iconKey" | "customIconId">): string {
  const icon = iconKey && !customIconId ? resolveIconByKey(iconKey) : undefined;
  if (icon?.kind === "brand-svg" && icon.color) return icon.color;
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return WASHES[Math.abs(h) % WASHES.length];
}

const washOf = (wish: PictureWish) => {
  const c = washColor(wish);
  return `radial-gradient(120% 90% at 15% 10%, color-mix(in oklab, ${c} 70%, white) 0%, ${c} 55%, color-mix(in oklab, ${c} 70%, black) 100%)`;
};

// The wish's own colour: its photo's tint, or its wash. Nudged toward the
// text colour so it reads on a light and a dark page alike.
export function wishColor(wish: PictureWish): string {
  return `color-mix(in oklab, ${wish.photo?.tint ?? washColor(wish)} 80%, var(--foreground) 20%)`;
}

// A row's picture: the photo, or the wish's icon.
export function WishThumb({ wish, className }: { wish: PictureWish; className?: string }) {
  if (!wish.photo) return <WishIcon wish={wish} size="lg" className={className} />;
  return <PhotoFill src={wishPhotos.url(wish.id, wish.photo, "small")} photo={wish.photo} className={cn("size-12 shrink-0 rounded-xl p-1", className)} />;
}

// The photo, or the icon on the wish's own colour, at any shape.
export function WishPicture({ wish, iconSize = "lg", className }: { wish: PictureWish; iconSize?: IconSize; className?: string }) {
  if (wish.photo) return <PhotoFill src={wishPhotos.url(wish.id, wish.photo, "small")} photo={wish.photo} className={className} />;
  return (
    <span className={cn("flex items-center justify-center overflow-hidden text-white", className)} style={{ background: washOf(wish) }}>
      <WishIcon wish={wish} size={iconSize} bare />
    </span>
  );
}

// Quieter than a wish's own picture: it isn't one yet.
export function IdeaPicture({ idea, className }: { idea: WishIdea; className?: string }) {
  const color = washColor({ id: idea.name, iconKey: idea.iconKey });
  return (
    <span
      className={cn("flex items-center justify-center overflow-hidden", className)}
      style={{ background: `color-mix(in oklab, ${color} 28%, transparent)` }}
    >
      <WishIcon wish={idea} size="xl" bare />
    </span>
  );
}

// A gallery card's picture. Cooling off frosts it until the day it ends.
export function WishCardPicture({ wish, waitUntil }: { wish: Wish; waitUntil?: string }) {
  const { photo } = wish;
  if (!photo) {
    return (
      <div className="flex aspect-square flex-col justify-between p-4 text-white" style={{ background: washOf(wish) }}>
        <WishIcon wish={wish} size="md" className="bg-white/15" />
        <span className="text-title3 font-semibold leading-tight tracking-tight text-balance">{wishName(wish)}</span>
      </div>
    );
  }
  return (
    <div className="relative" style={{ aspectRatio: photoAspect(photo) }}>
      <PhotoFill
        src={wishPhotos.url(wish.id, photo, "small")}
        photo={photo}
        className="absolute inset-0"
        imageClassName={cn(waitUntil && "scale-110 blur-md saturate-50")}
      />
      {waitUntil && (
        <div className="absolute inset-0 flex items-center justify-center">
          <span className="flex items-center gap-1.5 rounded-full bg-black/35 px-3 py-1.5 text-caption font-medium text-white backdrop-blur-md">
            <Hourglass className="size-3.5" />
            Until {waitUntil}
          </span>
        </div>
      )}
    </div>
  );
}
