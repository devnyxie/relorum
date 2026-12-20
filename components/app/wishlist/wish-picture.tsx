"use client";

import { Gift, Hourglass } from "lucide-react";
import { resolveIconByKey, type ResolvedIcon } from "@/lib/icon-map";
import { cn } from "@/lib/utils";
import { wishPhotoUrl, type Wish, type WishPhoto } from "@/lib/wishes-api";
import { IconTile, type IconSize } from "../item-icon";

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

type PhotoWish = Pick<Wish, "id" | "photo" | "iconKey" | "customIconId">;

// The gallery keeps a photo's shape within 4:3 wide to 2:3 tall: variety
// without strips.
export function photoAspect({ width, height }: WishPhoto): string {
  return `${width} / ${Math.round(width * Math.min(Math.max(height / width, 0.75), 1.5))}`;
}

// A plain shot sits on a light card tinted by its own colour; multiply
// melts its white background into the card.
const mount = (tint: string) => `color-mix(in oklab, ${tint} 22%, #f4f2ee)`;

const WASHES = ["#5f8796", "#b0775a", "#6a5d8f", "#3f8a7d", "#8a6d3b", "#7d5a78", "#4f6f9a", "#7a8450"];

// A wish without a photo still gets a colour of its own, stable per wish.
function washColor(id: string): string {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return WASHES[Math.abs(h) % WASHES.length];
}

const washOf = (id: string) => {
  const c = washColor(id);
  return `radial-gradient(120% 90% at 15% 10%, color-mix(in oklab, ${c} 70%, white) 0%, ${c} 55%, color-mix(in oklab, ${c} 70%, black) 100%)`;
};

// The wish's own colour: its photo's tint, or its wash. Nudged toward the
// text colour so it reads on a light and a dark page alike.
export function wishColor(wish: Pick<Wish, "id" | "photo">): string {
  return `color-mix(in oklab, ${wish.photo?.tint ?? washColor(wish.id)} 80%, var(--foreground) 20%)`;
}

function PhotoImage({ wish, photo, size, className }: { wish: PhotoWish; photo: WishPhoto; size: "small" | "full"; className?: string }) {
  return (
    <img
      src={wishPhotoUrl(wish.id, photo, size)}
      alt=""
      loading="lazy"
      className={cn(photo.plain ? "max-h-full max-w-full object-contain mix-blend-multiply" : "absolute inset-0 size-full object-cover", className)}
    />
  );
}

// Filled by the photo, mounted if it's plain. Its tint shows while it loads.
export function PhotoFill({ wish, photo, size, className, imageClassName }: {
  wish: PhotoWish;
  photo: WishPhoto;
  size: "small" | "full";
  className?: string;
  imageClassName?: string;
}) {
  return (
    <div
      className={cn("relative flex items-center justify-center overflow-hidden", photo.plain && "p-[8%]", className)}
      style={{ background: photo.plain ? mount(photo.tint) : photo.tint }}
    >
      <PhotoImage wish={wish} photo={photo} size={size} className={imageClassName} />
    </div>
  );
}

// A row's picture: the photo, or the wish's icon.
export function WishThumb({ wish, className }: { wish: PhotoWish; className?: string }) {
  if (!wish.photo) return <WishIcon wish={wish} size="lg" className={className} />;
  return <PhotoFill wish={wish} photo={wish.photo} size="small" className={cn("size-12 shrink-0 rounded-xl p-1", className)} />;
}

// A gallery card's picture. Cooling off frosts it until the day it ends.
export function WishCardPicture({ wish, waitUntil }: { wish: Wish; waitUntil?: string }) {
  const { photo } = wish;
  if (!photo) {
    return (
      <div className="flex aspect-[5/4] flex-col justify-between p-4 text-white" style={{ background: washOf(wish.id) }}>
        <WishIcon wish={wish} size="md" className="bg-white/15" />
        <span className="text-title3 font-semibold leading-tight tracking-tight text-balance">{wish.name}</span>
      </div>
    );
  }
  return (
    <div className="relative" style={{ aspectRatio: photoAspect(photo) }}>
      <PhotoFill
        wish={wish}
        photo={photo}
        size="small"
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
