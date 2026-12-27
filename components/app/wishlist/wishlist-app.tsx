"use client";

import { useState } from "react";
import { Gift, LayoutGrid, List } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Skeleton } from "@/components/ui/skeleton";
import { useAppState } from "@/lib/app-state";
import { usePrimaryCurrency } from "@/lib/auth-context";
import { formatWholePrice } from "@/lib/domain";
import { useWishlistView, type WishlistLayout } from "@/lib/view-settings";
import { affordability } from "@/lib/wish-afford";
import { openThenDecided } from "@/lib/wish-order";
import { currentPrice, stageOf, type Wish, type WishStage } from "@/lib/wishes-api";
import { GallerySkeleton } from "../gallery-skeleton";
import { LoadError } from "../load-error";
import { PageAddButton, PageHeader } from "../page-header";
import { ViewChoice, ViewMenu, type ViewChoiceOption } from "../view-menu";
import { usePhotoInput } from "../use-photo-input";
import { WishBoard } from "./wish-board";

type Tab = "all" | WishStage;

const EMPTY: Record<WishStage, string> = {
  wanted: "Nothing waiting on your wishlist.",
  saving: "Not saving for anything yet. Open a wish and start saving to keep money aside for it.",
  done: "Nothing bought or let go yet.",
};

const LAYOUTS: ViewChoiceOption<WishlistLayout>[] = [
  { value: "gallery", label: "Gallery", Icon: LayoutGrid },
  { value: "list", label: "List", Icon: List },
];

export function WishlistApp() {
  const { wishes, wishesLoading, wishesFailed, refreshWishes, openWish, openAddWish, moveWish, addWishFromPhoto, addWishOpen, viewingWishId, addOpen, openItemId } =
    useAppState();
  const primary = usePrimaryCurrency();
  const [tab, setTab] = useState<Tab>("all");
  const { layout, setLayout } = useWishlistView();
  const open = wishes.filter((w) => !w.outcome);
  const shown = wishes.filter((w) => tab === "all" || stageOf(w) === tab).sort(openThenDecided);
  const count = (s: WishStage) => wishes.filter((w) => stageOf(w) === s).length;
  // A picture pasted into an open sheet is that sheet's.
  const { dragging, dropProps } = usePhotoInput({
    active: !addWishOpen && viewingWishId === null && !addOpen && openItemId === null,
    onPick: (photo) => addWishFromPhoto(photo, primary),
  });

  return (
    <main className="relative flex min-h-0 min-w-0 flex-1 flex-col bg-background" {...dropProps}>
      {dragging && (
        <div className="pointer-events-none absolute inset-2 z-10 flex animate-fade-in items-center justify-center rounded-2xl border-2 border-dashed border-accent bg-background/80 text-subhead text-foreground">
          Drop to add it to your wishlist
        </div>
      )}
      <PageHeader section="wishlist" column="2xl" detail={open.length || undefined}>
        {wishes.length > 0 && (
          <>
            <ViewMenu>
              <ViewChoice label="Layout" value={layout} options={LAYOUTS} onChange={setLayout} />
            </ViewMenu>
            <PageAddButton label="Add wish" onClick={openAddWish} />
          </>
        )}
      </PageHeader>
      {/* Stable gutter: tabs of different heights mustn't shift the page sideways. */}
      <div className="min-h-0 flex-1 overflow-y-auto [scrollbar-gutter:stable]">
        {wishesLoading && wishes.length === 0 ? (
          <WishlistSkeleton layout={layout} />
        ) : wishesFailed && wishes.length === 0 ? (
          <LoadError title="Couldn't load your wishlist" onRetry={refreshWishes} className="h-full" />
        ) : wishes.length === 0 ? (
          <WishlistEmpty onAdd={openAddWish} />
        ) : (
          <div className="min-h-full overflow-clip">
            <div className="mx-auto flex max-w-2xl flex-col gap-5 p-6">
              {open.length > 0 && <WishlistSummary open={open} />}
              <SegmentedControl
                value={tab}
                onChange={setTab}
                ariaLabel="Show"
                options={[
                  { value: "all", label: "All", count: open.length },
                  { value: "wanted", label: "Wanted", count: count("wanted") },
                  { value: "saving", label: "Saving", count: count("saving") },
                  { value: "done", label: "Done", count: count("done") },
                ]}
              />
              {shown.length === 0 && tab !== "all" ? (
                <p key={tab} className="mx-auto max-w-sm animate-fade-in py-10 text-center text-footnote text-muted-foreground">
                  {EMPTY[tab]}
                </p>
              ) : (
                <WishBoard key={`${tab}-${layout}`} wishes={shown} layout={layout} dimDecided={tab === "all"} onOpen={openWish} onMove={moveWish} />
              )}
            </div>
          </div>
        )}
      </div>
    </main>
  );
}

// What the open wishes still need (their prices less what's set aside), and
// how many fit what's free right now.
function WishlistSummary({ open }: { open: Wish[] }) {
  const { money } = useAppState();
  const primary = usePrimaryCurrency();
  const priced = open.filter((w) => currentPrice(w) && w.primaryRate != null);
  const total = priced.reduce((sum, w) => sum + Math.max(0, currentPrice(w)! - parseFloat(w.progress)) * w.primaryRate!, 0);
  const fits = open.filter((w) => affordability(w, money).kind === "fits").length;
  const flexible = money?.flexible;

  return (
    <p className="px-1 text-footnote text-muted-foreground">
      <span className="font-medium tabular-nums text-foreground">{formatWholePrice(total, primary)}</span> still needed
      {priced.length < open.length && <> ({open.length - priced.length} without a price)</>}
      {flexible && (
        <>
          <span className="text-faint"> · </span>
          <span className={fits > 0 ? "text-(--chart-balance)" : undefined}>
            {fits === 0 ? "none fit now" : fits === open.length ? "all fit now" : `${fits} of ${open.length} fit now`}
          </span>
          <span className="text-faint"> · </span>
          {formatWholePrice(parseFloat(flexible.ready_now), money!.currency)} free before payday
        </>
      )}
    </p>
  );
}

function WishlistEmpty({ onAdd }: { onAdd: () => void }) {
  return (
    <Empty className="h-full">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <Gift />
        </EmptyMedia>
        <EmptyTitle>Things you want</EmptyTitle>
        <EmptyDescription>
          Note what you&apos;d like to buy and what it costs, or paste a picture of it. Each one shows when it fits what&apos;s free, and money you
          set aside for it stays out of what&apos;s free to spend.
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button size="lg" onClick={onAdd}>
          Add a wish
        </Button>
      </EmptyContent>
    </Empty>
  );
}

function WishlistSkeleton({ layout }: { layout: WishlistLayout }) {
  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-5 p-6">
      <Skeleton className="h-24 w-full rounded-xl" />
      {layout === "gallery" ? (
        <GallerySkeleton />
      ) : (
        <Card>
          <CardContent className="flex flex-col gap-3">
            {Array.from({ length: 4 }, (_, i) => (
              <Skeleton key={i} className="h-12 w-full" />
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
