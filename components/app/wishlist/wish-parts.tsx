"use client";

import { Check } from "lucide-react";
import { useAppState } from "@/lib/app-state";
import { formatWholePrice, toISO, withYear } from "@/lib/domain";
import { cn } from "@/lib/utils";
import { affordability, coolingOff, type Affordability } from "@/lib/wish-afford";
import { wishPaceCaption } from "@/lib/wish-pace";
import { currentPrice, stageOf, type Wish } from "@/lib/wishes-api";
import { ApproxPrimary } from "../approx-primary";
import { wishSegments } from "./wish-holdings";
import { WishCardPicture, wishColor, WishThumb } from "./wish-picture";
import { WishProgressBar } from "./wish-progress-bar";

export const NOTE_PLACEHOLDER = "Size, colour, which shop…";

export function useAffordability(wish: Wish): Affordability {
  const { money } = useAppState();
  return affordability(wish, money);
}

export function affordSentence(a: Affordability, currency: string): string {
  switch (a.kind) {
    case "fits":
      return `Fits in what's free before payday, with ${formatWholePrice(a.spare, currency)} to spare after it.`;
    case "months":
      return `At what you usually have left over, about ${a.months === 1 ? "a month" : `${a.months} months`} until it fits.`;
    case "stretch":
      return `${formatWholePrice(a.short, currency)} more than is free before payday, and lately little is left over by the next one.`;
    case "unpriced":
      return "Add a price to see when it fits.";
    case "unknown":
      return "Once Flexible knows your payday, this shows when it fits.";
  }
}

// What a row says under the name: how it ended, or whether it's still
// cooling off and whether it fits now. Anything longer is the sheet's.
export function WishStatus({ wish, className }: { wish: Wish; className?: string }) {
  const a = useAffordability(wish);
  const today = toISO(new Date());

  if (wish.outcome) {
    const { kind, decidedOn, purchase } = wish.outcome;
    return (
      <span className={cn("text-caption text-muted-foreground", className)}>
        {kind === "bought" ? "Bought" : "Let go"} {withYear(decidedOn)}
        {purchase && ` · ${purchase.name}`}
      </span>
    );
  }
  const fits = a.kind === "fits";
  const waiting = coolingOff(wish, today);
  if (!fits && !waiting) return null;
  return (
    <span className={cn("text-caption", className)}>
      {waiting && <span className="text-muted-foreground">Wait until {withYear(wish.decideAfter!)}</span>}
      {waiting && fits && <span className="text-faint"> · </span>}
      {fits && <span className="text-(--chart-balance)">Fits now</span>}
    </span>
  );
}

// What it costs; for a wish let go, what letting it go kept.
export function WishPrice({ wish, className }: { wish: Wish; className?: string }) {
  const price = currentPrice(wish);
  if (price == null) return null;
  const kept = wish.outcome?.kind === "dropped";
  return (
    <span className={cn("flex shrink-0 flex-col items-end text-footnote tabular-nums", kept ? "text-(--chart-balance)" : "text-foreground", className)}>
      {kept && "kept "}
      {formatWholePrice(price, wish.currency)}
      {!kept && <ApproxPrimary amount={price} currency={wish.currency} rate={wish.primaryRate} className="text-caption" />}
    </span>
  );
}

// A bought wish's picture carries a check.
function OutcomeMark({ wish, children }: { wish: Wish; children: React.ReactNode }) {
  if (wish.outcome?.kind !== "bought") return children;
  return (
    <span className="relative shrink-0">
      {children}
      <span className="absolute -right-1 -bottom-1 flex size-4.5 items-center justify-center rounded-full bg-(--chart-balance) text-white ring-2 ring-background">
        <Check className="size-3" strokeWidth={3} />
      </span>
    </span>
  );
}

// A row in a wishlist: picture, name, what it costs, whether it fits, and -
// once saving - how far along it is. `detailed` adds how it's being saved
// for. The whole row opens the wish's sheet.
export function WishRow({ wish, onOpen, detailed = false, className }: { wish: Wish; onOpen: (id: string) => void; detailed?: boolean; className?: string }) {
  const { accounts } = useAppState();
  const stage = stageOf(wish);
  const price = currentPrice(wish);
  const progress = parseFloat(wish.progress);
  const caption = detailed && stage === "saving" ? wishPaceCaption(wish, accounts) : null;

  return (
    <li className={className}>
      <button
        type="button"
        onClick={() => onOpen(wish.id)}
        className="flex w-full items-center gap-3 rounded-xl px-2 py-3 text-left outline-none transition-colors active:bg-raised hover:bg-raised focus-visible:ring-2 focus-visible:ring-ring/50"
      >
        <OutcomeMark wish={wish}>
          <WishThumb wish={wish} className={cn(wish.outcome?.kind === "dropped" && "opacity-50 grayscale")} />
        </OutcomeMark>
        <div className={cn("flex min-w-0 flex-1 flex-col gap-1", wish.outcome?.kind === "dropped" && "opacity-70")}>
          <span className="flex min-w-0 items-center gap-1.5">
            {wish.priority === "high" && stage !== "done" && (
              <span className="size-1.5 shrink-0 rounded-full bg-accent" aria-label="High priority" />
            )}
            <span className="truncate text-subhead text-foreground">{wish.name}</span>
          </span>
          {stage === "saving" && (
            <>
              <span className="text-caption tabular-nums text-muted-foreground">
                {formatWholePrice(progress, wish.currency)} set aside
              </span>
              {price != null && (
                <WishProgressBar progress={progress} target={price} segments={wishSegments(wish, accounts)} className="h-1 w-full" />
              )}
            </>
          )}
          <WishStatus wish={wish} />
          {caption && <span className="text-caption leading-snug text-muted-foreground">{caption}</span>}
        </div>
        <WishPrice wish={wish} />
      </button>
    </li>
  );
}

// A gallery card: the picture, and under it - never on it - the name, price
// and whether it fits now; once saving, how far along it is, in the wish's
// own colour; once decided, how it ended.
export function WishCard({ wish, onOpen, className }: { wish: Wish; onOpen: (id: string) => void; className?: string }) {
  const price = currentPrice(wish);
  const stage = stageOf(wish);
  const waiting = stage !== "done" && coolingOff(wish, toISO(new Date()));
  const fits = useAffordability(wish).kind === "fits" && stage !== "done";
  const saving = stage === "saving";
  const dropped = wish.outcome?.kind === "dropped";
  const progress = parseFloat(wish.progress);
  const priceLabel = price != null && (
    <span className={cn("shrink-0 text-footnote tabular-nums", dropped ? "text-(--chart-balance)" : "text-foreground")}>
      {dropped && "kept "}
      {formatWholePrice(price, wish.currency)}
    </span>
  );
  const name = wish.photo && (
    <span className="flex min-w-0 items-center gap-1.5">
      {wish.priority === "high" && stage !== "done" && <span className="size-1.5 shrink-0 rounded-full bg-accent" aria-label="High priority" />}
      <span className="truncate text-footnote font-medium text-foreground">{wish.name}</span>
    </span>
  );

  return (
    <button
      type="button"
      onClick={() => onOpen(wish.id)}
      className={cn("flex flex-col gap-2 rounded-2xl text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/50", className)}
    >
      <div className={cn("overflow-hidden rounded-2xl ring-1 ring-foreground/8", dropped && "opacity-60 grayscale")}>
        <WishCardPicture wish={wish} waitUntil={waiting ? withYear(wish.decideAfter!) : undefined} />
      </div>
      {saving ? (
        <div className="flex flex-col gap-1.5 px-0.5">
          <div className="flex items-baseline justify-between gap-2">
            {name || <span />}
            {price != null && (
              <span className="shrink-0 text-caption tabular-nums text-muted-foreground">{Math.min(100, Math.round((progress / price) * 100))}%</span>
            )}
          </div>
          {price != null && (
            <div className="h-1 w-full overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full transition-[width] duration-700 ease-out"
                style={{ width: `${Math.min(100, (progress / price) * 100)}%`, background: wishColor(wish) }}
              />
            </div>
          )}
          <span className="text-caption tabular-nums text-muted-foreground">
            {formatWholePrice(progress, wish.currency)}
            {price != null ? ` of ${formatWholePrice(price, wish.currency)}` : " set aside"}
          </span>
        </div>
      ) : (
        <div className="flex flex-col gap-0.5 px-0.5">
          {name ? (
            <div className="flex items-baseline justify-between gap-2">
              {name}
              {priceLabel}
            </div>
          ) : (
            priceLabel
          )}
          {fits && <span className="text-caption text-(--chart-balance)">Fits now</span>}
          {wish.outcome && <WishStatus wish={wish} />}
        </div>
      )}
    </button>
  );
}
