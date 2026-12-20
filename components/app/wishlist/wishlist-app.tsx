"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { Gift, LayoutGrid, List } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Skeleton } from "@/components/ui/skeleton";
import { IconTooltip } from "@/components/ui/tooltip";
import { useAppState } from "@/lib/app-state";
import { usePrimaryCurrency } from "@/lib/auth-context";
import { formatWholePrice } from "@/lib/domain";
import { useStoredChoice } from "@/lib/use-stored-choice";
import { cn } from "@/lib/utils";
import { affordability, byPriority } from "@/lib/wish-afford";
import { currentPrice, stageOf, type Wish, type WishStage } from "@/lib/wishes-api";
import { GLASS } from "../glass";
import { LoadError } from "../load-error";
import { PageAddButton, PageHeader } from "../page-header";
import { WishCard, WishRow } from "./wish-parts";

// Newest decision first.
const byDecided = (a: Wish, b: Wish) => b.outcome!.decidedOn.localeCompare(a.outcome!.decidedOn);

const EMPTY: Record<WishStage, string> = {
  wanted: "Nothing waiting on your wishlist.",
  saving: "Not saving for anything yet. Open a wish and start saving to keep money aside for it.",
  done: "Nothing bought or let go yet.",
};

const VIEWS = ["list", "gallery"] as const;
type View = (typeof VIEWS)[number];

export function WishlistApp() {
  const { wishes, wishesLoading, wishesFailed, refreshWishes, openWish, openAddWish } = useAppState();
  const [stage, setStage] = useState<WishStage>("wanted");
  const [view, setView] = useStoredChoice<View>("wishlist:view", VIEWS, "list");
  // Done is a short archive: always a list.
  const gallery = view === "gallery" && stage !== "done";
  const open = wishes.filter((w) => !w.outcome);
  const shown = wishes.filter((w) => stageOf(w) === stage).sort(stage === "done" ? byDecided : byPriority);
  const count = (s: WishStage) => wishes.filter((w) => stageOf(w) === s).length;

  return (
    <main className="relative flex min-h-0 min-w-0 flex-1 flex-col bg-background">
      <PageHeader section="wishlist" column="2xl" detail={open.length || undefined} />
      {/* Stable gutter: tabs of different heights mustn't shift the page sideways. */}
      <div className="min-h-0 flex-1 overflow-y-auto [scrollbar-gutter:stable]">
        {wishesLoading && wishes.length === 0 ? (
          <WishlistSkeleton />
        ) : wishesFailed && wishes.length === 0 ? (
          <LoadError title="Couldn't load your wishlist" onRetry={refreshWishes} className="h-full" />
        ) : wishes.length === 0 ? (
          <WishlistEmpty onAdd={openAddWish} />
        ) : (
          <div className="mx-auto flex max-w-2xl flex-col gap-5 p-6">
            {open.length > 0 && <WishlistSummary open={open} />}
            <div className="flex items-center gap-3">
              <SegmentedControl
                value={stage}
                onChange={setStage}
                ariaLabel="Show"
                options={[
                  { value: "wanted", label: `Wanted · ${count("wanted")}` },
                  { value: "saving", label: `Saving · ${count("saving")}` },
                  { value: "done", label: `Done · ${count("done")}` },
                ]}
              />
              {stage !== "done" && (
                <IconTooltip
                  label={view === "list" ? "Show as gallery" : "Show as list"}
                  side="bottom"
                  onClick={() => setView(view === "list" ? "gallery" : "list")}
                  render={<Button variant="ghost" size="icon-lg" aria-label={view === "list" ? "Show as gallery" : "Show as list"} className="shrink-0 rounded-full" />}
                >
                  {view === "list" ? <LayoutGrid className="size-4" /> : <List className="size-4" />}
                </IconTooltip>
              )}
              <PageAddButton label="Add wish" onClick={openAddWish} />
            </div>
            {shown.length === 0 ? (
              <p key={stage} className="mx-auto max-w-sm animate-fade-in py-10 text-center text-footnote text-muted-foreground">
                {EMPTY[stage]}
              </p>
            ) : gallery ? (
              <Gallery key={stage} wishes={shown} onOpen={openWish} />
            ) : (
              <Card key={stage} className={cn("py-1", GLASS)}>
                <CardContent className="px-2">
                  <ul className="flex flex-col divide-y divide-border">
                    {shown.map((wish) => (
                      <WishRow key={wish.id} wish={wish} onOpen={openWish} detailed={stage === "saving"} />
                    ))}
                  </ul>
                </CardContent>
              </Card>
            )}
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

// Columns filled in turn, not shortest-first, so priority still reads left
// to right, row by row.
function Gallery({ wishes, onOpen }: { wishes: Wish[]; onOpen: (id: string) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [count, setCount] = useState(2);
  // Measured before paint, so the first frame already has its columns.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const columnsFor = (width: number) => (width < 520 ? 2 : 3);
    setCount(columnsFor(el.clientWidth));
    const observer = new ResizeObserver(([entry]) => setCount(columnsFor(entry.contentRect.width)));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const columns = Array.from({ length: count }, (_, c) => wishes.filter((_, i) => i % count === c));
  return (
    <div ref={ref} className="flex animate-fade-in items-start gap-3 sm:gap-4">
      {columns.map((column, c) => (
        <div key={c} className="flex min-w-0 flex-1 flex-col gap-5">
          {column.map((wish) => (
            <WishCard key={wish.id} wish={wish} onOpen={onOpen} />
          ))}
        </div>
      ))}
    </div>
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
          Note what you&apos;d like to buy and what it costs. Each one shows when it fits what&apos;s free, and money you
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

function WishlistSkeleton() {
  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-5 p-6">
      <Skeleton className="h-24 w-full rounded-xl" />
      <Card>
        <CardContent className="flex flex-col gap-3">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
