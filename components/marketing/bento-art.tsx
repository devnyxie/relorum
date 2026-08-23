// Decorative background art for the bento grid on the waitlist page.
// Each is a generated glossy 3D render for its category, anchored to bleed
// off the card's bottom/right edge (clipped by the card's overflow-hidden).

import Image from "next/image";

export function SubscriptionArt() {
  return (
    <div
      className="pointer-events-none absolute -right-3 bottom-0 h-16 sm:h-24 lg:h-full"
      style={{ aspectRatio: "3 / 2" }}
    >
      <Image
        src="/bento/subs.png"
        alt=""
        fill
        sizes="500px"
        className="object-contain object-right mix-blend-screen"
      />
    </div>
  );
}

export function ConsumableArt() {
  return (
    <div
      className="pointer-events-none absolute -bottom-2 -right-3 h-[80%]"
      style={{ aspectRatio: "1136 / 1385" }}
    >
      <Image
        src="/bento/beans.png"
        alt=""
        fill
        sizes="260px"
        className="object-contain object-bottom"
      />
    </div>
  );
}

export function DurableArt() {
  return (
    <div
      className="pointer-events-none absolute -bottom-2 -right-3 h-[80%]"
      style={{ aspectRatio: "1145 / 1374" }}
    >
      <Image
        src="/bento/shoes.png"
        alt=""
        fill
        sizes="260px"
        className="object-contain object-bottom"
      />
    </div>
  );
}

export function ObligationArt() {
  return (
    <div
      className="pointer-events-none absolute -bottom-2 -right-3 h-[80%]"
      style={{ aspectRatio: "2 / 3" }}
    >
      <Image
        src="/bento/obligations.png"
        alt=""
        fill
        sizes="260px"
        className="object-contain object-bottom mix-blend-screen"
      />
    </div>
  );
}
