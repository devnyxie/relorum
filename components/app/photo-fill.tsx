import type { Photo } from "@/lib/photos";
import { cn } from "@/lib/utils";

// A photo keeps its shape, in the gallery and as a cover, within 4:3 wide
// to 2:3 tall: variety without strips.
export function photoAspect({ width, height }: Photo): string {
  return `${width} / ${Math.round(width * Math.min(Math.max(height / width, 0.75), 1.5))}`;
}

// A plain shot sits on a light card tinted by its own colour; multiply
// melts its white background into the card.
const mount = (tint: string) => `color-mix(in oklab, ${tint} 22%, #f4f2ee)`;

// Filled by the photo, mounted if it's plain. Its tint shows while it loads.
export function PhotoFill({ src, photo, className, imageClassName }: {
  src: string;
  photo: Photo;
  className?: string;
  imageClassName?: string;
}) {
  return (
    <div
      className={cn("relative flex items-center justify-center overflow-hidden", photo.plain && "p-[8%]", className)}
      style={{ background: photo.plain ? mount(photo.tint) : photo.tint }}
    >
      <img
        src={src}
        alt=""
        loading="lazy"
        draggable={false}
        className={cn(photo.plain ? "max-h-full max-w-full object-contain mix-blend-multiply" : "absolute inset-0 size-full object-cover", imageClassName)}
      />
    </div>
  );
}
