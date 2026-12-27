"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronRight, X } from "lucide-react";
import { GLASS } from "@/components/app/glass";
import { ChartCard } from "@/components/app/items-insights";
import { longestMonth, type SpendingHistory, type SpendingMonth } from "@/lib/spending-history";
import { cn } from "@/lib/utils";
import { ArrowButton } from "./arrow-button";
import { CategoryFilter } from "./category-filter";
import { cutAt } from "./loose-month";
import { graphFor } from "./list-row";
import { MonthPanel } from "./month-panel";
import { isWide } from "./panel-layout";
import { monthBox, stageHeight, stepOf } from "./river";
import { RiverStrip } from "./river-strip";
import { useMerchants } from "./use-merchants";
import { useOpenMonth } from "./use-open-month";
import { useSideScroll } from "./use-side-scroll";
import { useStreams } from "./use-streams";

// At least; it grows until every category of the fullest month has a row.
const RIVER_HEIGHT = 196;

// Spending by category, flowing from month to month. Tapping a month parts the river and
// shows what it went on, and tapping a category there who it was paid to; tapping the month
// again closes it. Needs at least one month.
export function RiverCard({
  history,
  bank,
  currency,
  onOpenMerchant,
  className,
}: {
  history: SpendingHistory;
  // Whose spending it is; null for every bank.
  bank: string | null;
  currency: string;
  // null: the category's whole month.
  onOpenMerchant: (month: string, category: string, merchant: string | null) => void;
  className?: string;
}) {
  const { months } = history;
  const count = months.length;
  const scroll = useSideScroll({ startAtEnd: true });
  const { width, more, scrollBy } = scroll;
  // One height for every month, so nothing moves on opening one.
  const height = Math.max(RIVER_HEIGHT, graphFor(longestMonth(history)));
  const streams = useStreams(history, height);
  const [scrolled, setScrolled] = useState(0);
  const stage = useRef<HTMLDivElement>(null);
  const step = stepOf(width, count);

  // The month closes into the river where that is now: another month may be open by then,
  // or the phone turned.
  const bringIntoView = (i: number) => {
    const el = scroll.ref.current;
    if (!el) return;
    const left = Math.max((i + 1) * step - width, Math.min(i * step, el.scrollLeft));
    el.scrollTo({ left, behavior: "instant" });
    setScrolled(el.scrollLeft);
  };
  const { rootProps, closeRef, index, open, t, parted, show, close, move } = useOpenMonth(count, bringIntoView, () => {
    streams.showAll();
    return streams.picked !== null;
  });
  const merchants = useMerchants(bank, history, open);
  const range = count > 1 ? `Last ${count} months` : "This month";

  const x = index * step - scrolled;
  const box = monthBox(index, count, step);
  const closeLabel = `Close ${months[index].name}, show all months`;

  // With the strip locked, a sideways trackpad swipe would take the browser back a page.
  useEffect(() => {
    const el = stage.current;
    if (!el || !parted) return;
    const hold = (event: WheelEvent) => {
      if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) event.preventDefault();
    };
    el.addEventListener("wheel", hold, { passive: false });
    return () => el.removeEventListener("wheel", hold);
  }, [parted]);

  const openMonth = (i: number) => {
    // Stops a drag that's still gliding.
    scrollBy(0);
    setScrolled(scroll.ref.current?.scrollLeft ?? 0);
    show(i);
  };

  return (
    <div {...rootProps} className={className}>
      <ChartCard
        title={parted && count > 1 ? <OpenTitle range={range} month={months[index]} wide={isWide(width)} t={t} /> : range}
        className={GLASS}
        action={
          <div className="relative -mr-2 flex h-4 items-center">
            {(more.left || more.right) && (
              <div className="flex" inert={parted} style={{ opacity: 1 - t }}>
                <ArrowButton side="left" label="Earlier months" disabled={!more.left} onClick={() => scrollBy(-step * 3)} />
                <ArrowButton side="right" label="Later months" disabled={!more.right} onClick={() => scrollBy(step * 3)} />
              </div>
            )}
            {parted && (
              <div className="absolute right-0 flex" inert={!open} style={{ opacity: t }}>
                <ArrowButton side="left" label="Previous month" disabled={index === 0} onClick={() => move(-1)} />
                <ArrowButton side="right" label="Next month" disabled={index === count - 1} onClick={() => move(1)} />
                <button
                  type="button"
                  aria-label={closeLabel}
                  onClick={close}
                  className="ml-2 flex size-9 items-center justify-center rounded-full bg-raised text-foreground transition-colors hover:bg-foreground/15"
                >
                  <X className="size-4" aria-hidden />
                </button>
              </div>
            )}
          </div>
        }
      >
        <div className="@container flex flex-col">
          {/* clip, not hidden: focusing a row must not scroll the card. */}
          <div ref={stage} className="-mx-2 overflow-clip px-2">
            <div className={cn("relative", width === 0 && "invisible")} style={{ height: stageHeight(height) }}>
              <RiverStrip
                months={months}
                streams={streams}
                currency={currency}
                step={step}
                height={height}
                scroll={scroll}
                parting={parted ? { index, left: x * t, right: (width - x - step) * t, fade: Math.max(0, 1 - t * 1.3) } : null}
                onOpen={openMonth}
              />
              {parted && (
                <MonthPanel
                  closeRef={closeRef}
                  closeLabel={closeLabel}
                  onClose={close}
                  history={history}
                  month={months[index]}
                  amount={streams.amounts[index]}
                  currency={currency}
                  layers={streams.goal.map((l) => ({ ...l, heights: [l.heights[index]] }))}
                  cut={cutAt(streams.goal, index)}
                  streams={streams}
                  merchants={merchants}
                  onOpenMerchant={(category, merchant) => onOpenMerchant(months[index].key, category, merchant)}
                  home={{ x: box.x - scrolled, width: box.width }}
                  cardWidth={width}
                  height={height}
                  t={t}
                />
              )}
            </div>
          </div>
          {/* On a phone an open month's list stands in for it. */}
          <Folding by={isWide(width) ? 0 : t}>
            <CategoryFilter streams={streams} />
          </Folding>
        </div>
      </ChartCard>
    </div>
  );
}

// 0 leaves its content as it is, 1 folds it away.
function Folding({ by, children }: { by: number; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)]" inert={by > 0} style={{ gridTemplateRows: `${1 - by}fr`, opacity: 1 - by }}>
      <div className={cn("min-h-0 pt-3", by > 0 && "overflow-hidden")} style={by > 0 ? { paddingTop: `${(1 - by) * 0.75}rem` } : undefined}>
        {children}
      </div>
    </div>
  );
}

// A phone has room for where you are, not for the way there.
function OpenTitle({ range, month, wide, t }: { range: string; month: SpendingMonth; wide: boolean; t: number }) {
  const name = (
    <span className="text-foreground" style={{ opacity: t }}>
      {month.name}
    </span>
  );
  if (!wide) return name;
  return (
    <span className="flex items-center gap-1.5">
      {range}
      <ChevronRight className="size-3 shrink-0" style={{ opacity: t }} aria-hidden />
      {name}
    </span>
  );
}
