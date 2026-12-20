"use client";

import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { useAppState } from "@/lib/app-state";
import { byPriority } from "@/lib/wish-afford";
import { stageOf, type Wish } from "@/lib/wishes-api";
import { GLASS } from "../glass";
import { WishRow } from "./wish-parts";

const SHOWN = 3;

// Saving first (money's already on it), then the most wanted.
function byStageThenPriority(a: Wish, b: Wish): number {
  return Number(stageOf(b) === "saving") - Number(stageOf(a) === "saving") || byPriority(a, b);
}

const COPY = {
  home: { title: "Wishlist", empty: "Want something? Note it here and see when it fits what's free.", action: "+ Add a wish" },
  saving: { title: "Saving", empty: "Saving for something? Money you set aside for a wish stays out of Flexible.", action: "Open wishlist" },
} as const;

// "home": the few most wanted, and the way to the wishlist at phone width,
// where the tab bar has no room for it. "saving" (Expenses, beside
// Flexible): only what's being saved for, with how.
export function WishlistWidget({ variant = "home" }: { variant?: "home" | "saving" }) {
  const { wishes, wishesLoading, openWish, openAddWish } = useAppState();
  const saving = variant === "saving";
  const shown = wishes
    .filter((w) => (saving ? stageOf(w) === "saving" : !w.outcome))
    .sort(byStageThenPriority);
  if (wishesLoading && wishes.length === 0) return null;
  const copy = COPY[variant];

  if (shown.length === 0) {
    const className =
      "flex min-h-14 w-full items-center justify-between gap-3 rounded-xl border border-dashed border-border px-4 py-3 text-left text-footnote text-muted-foreground transition-colors active:bg-muted/60 hover:border-accent/60 hover:text-foreground";
    const content = (
      <>
        <span>{copy.empty}</span>
        <span className="shrink-0 font-medium text-accent">{copy.action}</span>
      </>
    );
    return (
      <div className="flex flex-col gap-2">
        <h2 className="text-caption2 font-medium uppercase tracking-widest text-faint">{copy.title}</h2>
        {saving ? (
          <Link href="/wishlist" className={className}>
            {content}
          </Link>
        ) : (
          <button type="button" onClick={openAddWish} className={className}>
            {content}
          </button>
        )}
      </div>
    );
  }

  const limit = saving ? shown.length : SHOWN;
  return (
    <Card className={GLASS}>
      <CardContent className="flex flex-col gap-1">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-caption2 font-medium uppercase tracking-widest text-faint">{copy.title}</h2>
          <Link
            href="/wishlist"
            className="-my-2 -mr-2 flex h-11 items-center gap-0.5 rounded-lg px-2 text-footnote font-medium text-accent transition-colors active:bg-muted/60"
          >
            {shown.length > limit ? `All ${shown.length}` : "Wishlist"}
            <ChevronRight className="size-4" />
          </Link>
        </div>
        <ul className="-mx-2 flex flex-col">
          {shown.slice(0, limit).map((wish) => (
            <WishRow key={wish.id} wish={wish} onOpen={openWish} detailed={saving} />
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
