"use client";

import { Card, CardContent } from "@/components/ui/card";
import { useAppState } from "@/lib/app-state";
import { byPosition } from "@/lib/wish-order";
import { GLASS } from "../glass";
import { WidgetTitle, WishlistLink } from "./widget-parts";
import { WishRow } from "./wish-parts";

const SHOWN = 3;

// Home: the few most wanted.
export function WishlistWidget() {
  const { wishes, wishesLoading, openWish, openAddWish } = useAppState();
  const open = wishes.filter((w) => !w.outcome).sort(byPosition);
  if (wishesLoading && wishes.length === 0) return null;

  if (open.length === 0) return <NoWishes onAdd={openAddWish} />;

  return (
    <Card className={GLASS}>
      <CardContent className="flex flex-col gap-1">
        <div className="flex items-center justify-between gap-3">
          <WidgetTitle />
          <WishlistLink>{open.length > SHOWN ? `All ${open.length}` : "Wishlist"}</WishlistLink>
        </div>
        <ul className="-mx-2 flex flex-col">
          {open.slice(0, SHOWN).map((wish) => (
            <WishRow key={wish.id} wish={wish} onOpen={openWish} />
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

function NoWishes({ onAdd }: { onAdd: () => void }) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-3">
        <WidgetTitle />
        <WishlistLink>Wishlist</WishlistLink>
      </div>
      <button
        type="button"
        onClick={onAdd}
        className="flex min-h-14 w-full items-center justify-between gap-3 rounded-xl border border-dashed border-border px-4 py-3 text-left text-footnote text-muted-foreground transition-colors active:bg-raised hover:border-accent/60 hover:text-foreground"
      >
        <span>Want something? Note it here and see when it fits what&apos;s free.</span>
        <span className="shrink-0 font-medium text-accent">+ Add a wish</span>
      </button>
    </div>
  );
}
