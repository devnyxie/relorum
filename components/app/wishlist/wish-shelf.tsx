"use client";

import { Plus } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { useAppState } from "@/lib/app-state";
import { formatWholePrice } from "@/lib/domain";
import { cn } from "@/lib/utils";
import { ideasBeside, type WishIdea } from "@/lib/wish-ideas";
import { byPosition } from "@/lib/wish-order";
import { currentPrice, stageOf, wishName, type Wish } from "@/lib/wishes-api";
import { GLASS } from "../glass";
import { WidgetTitle, WishlistLink } from "./widget-parts";
import { useAffordability } from "./wish-parts";
import { IdeaPicture, WishPicture } from "./wish-picture";

const PLACES = 4;
const FOCUS = "outline-none focus-visible:ring-2 focus-visible:ring-ring/50";
// Narrow, the tiles scroll sideways, sized so the third one peeks in.
const TILE = cn("group flex w-[42%] shrink-0 snap-start flex-col items-start gap-1 rounded-xl text-left @lg:w-auto @lg:min-w-0", FOCUS);
const PICTURE = "aspect-square w-full rounded-xl transition-opacity";

// Expenses: always four pictures, the most wanted first, ideas where there
// aren't enough wishes.
export function WishShelf() {
  const { wishes, wishesLoading, wishesFailed, money, openWish, openAddWish, openWishIdea } = useAppState();
  if ((wishesLoading || wishesFailed) && wishes.length === 0) return null;

  const open = wishes.filter((w) => !w.outcome).sort(byPosition);
  const free = money?.flexible ? parseFloat(money.flexible.ready_now) : 0;
  return (
    <Card className={GLASS}>
      <CardContent className="@container flex flex-col gap-3">
        <div className="flex flex-col">
          <div className="flex items-center justify-between gap-3">
            <WidgetTitle />
            {open.length > 0 ? (
              <WishlistLink>{open.length > PLACES ? `All ${open.length}` : "Wishlist"}</WishlistLink>
            ) : (
              <button
                type="button"
                onClick={openAddWish}
                className={cn("-my-2 -mr-2 flex h-11 items-center gap-1 rounded-lg px-2 text-footnote font-medium text-accent transition-colors hover:bg-raised", FOCUS)}
              >
                <Plus className="size-4" aria-hidden />
                Add
              </button>
            )}
          </div>
          {money && free > 0 && (
            <p className="text-footnote text-muted-foreground">
              <span className="font-medium tabular-nums text-(--chart-balance)">{formatWholePrice(free, money.currency)}</span> free to set aside before payday
            </p>
          )}
        </div>
        <div className="-mx-4 -my-1 flex snap-x scroll-px-4 gap-3 overflow-x-auto px-4 py-1 [scrollbar-width:none] @lg:grid @lg:grid-cols-4">
          {open.slice(0, PLACES).map((wish) => (
            <WishTile key={wish.id} wish={wish} onOpen={openWish} />
          ))}
          {ideasBeside(open, PLACES).map((idea) => (
            <IdeaTile key={idea.name} idea={idea} onPick={openWishIdea} />
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

function WishTile({ wish, onOpen }: { wish: Wish; onOpen: (id: string) => void }) {
  return (
    <button type="button" onClick={() => onOpen(wish.id)} className={TILE}>
      <WishPicture wish={wish} iconSize="xl" className={cn(PICTURE, "group-hover:opacity-90")} />
      <span className="w-full truncate text-footnote font-medium text-foreground">{wishName(wish)}</span>
      <Standing wish={wish} />
    </button>
  );
}

function Standing({ wish }: { wish: Wish }) {
  const fits = useAffordability(wish).kind === "fits";
  const price = currentPrice(wish);
  const priceLabel = price === null ? null : formatWholePrice(price, wish.currency);
  if (stageOf(wish) === "saving") {
    return (
      <span className="text-caption tabular-nums text-muted-foreground">
        {formatWholePrice(parseFloat(wish.progress), wish.currency)} {priceLabel ? `of ${priceLabel}` : "set aside"}
      </span>
    );
  }
  return (
    <span className="text-caption tabular-nums text-muted-foreground">
      {priceLabel ?? "No price yet"}
      {fits && <span className="text-(--chart-balance)"> · Fits now</span>}
    </span>
  );
}

function IdeaTile({ idea, onPick }: { idea: WishIdea; onPick: (idea: WishIdea) => void }) {
  return (
    <button type="button" onClick={() => onPick(idea)} className={TILE}>
      <span className="relative block w-full">
        <IdeaPicture idea={idea} className={cn(PICTURE, "group-hover:opacity-80")} />
        <span className="absolute right-2 bottom-2 flex size-6 items-center justify-center rounded-full bg-foreground text-background">
          <Plus className="size-4" aria-hidden />
        </span>
      </span>
      <span className="w-full truncate text-footnote text-foreground">{idea.name}</span>
      <span className="text-caption text-muted-foreground">Add an idea</span>
    </button>
  );
}
