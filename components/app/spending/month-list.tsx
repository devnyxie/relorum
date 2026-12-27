"use client";

import { useState } from "react";
import { ArrowLeft } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { CategoryDot } from "@/components/app/category-dot";
import { formatShare } from "@/lib/chart-format";
import { formatWholePrice } from "@/lib/domain";
import { monthCategories, type MonthCategory, type SpendingHistory, type SpendingMonth } from "@/lib/spending-history";
import { cn } from "@/lib/utils";
import { columnsOf, ROW, rowHeight } from "./list-row";
import { MerchantList } from "./merchant-list";
import { LABEL_ROOM } from "./river";
import { GLIDE } from "./use-glide";
import type { Merchants } from "./use-merchants";
import type { Streams } from "./use-streams";

const MOVE = "duration-350 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none";

interface MonthListProps {
  history: SpendingHistory;
  month: SpendingMonth;
  merchants: Merchants;
  currency: string;
  streams: Streams;
  // Room for bars and shares.
  wide: boolean;
  // Height of the graph it stands beside, in px.
  graph: number;
  // A merchant's row was pressed; null for several, or one without a name.
  onOpenMerchant: (category: string, merchant: string | null) => void;
}

// What the month went on, biggest first. A picked category rises to the top, where it leads
// back, and who it was paid to opens under it.
export function MonthList({ history, month, merchants, currency, streams, wide, graph, onOpenMerchant }: MonthListProps) {
  const still = useReducedMotion();
  const [moved, setMoved] = useState(false);
  const { picked } = streams;

  const spent = monthCategories(history, month);
  // Picked in another month, it stays on top with nothing under it.
  const missing = picked !== null && spent.every((c) => c.key !== picked) ? streams.categories.find((c) => c.key === picked) : undefined;
  const categories: MonthCategory[] = missing ? [...spent, { ...missing, amount: 0 }] : spent;
  if (categories.length === 0) return <p className="flex h-full items-center text-footnote text-muted-foreground">{month.current ? "Nothing spent yet." : "Nothing spent."}</p>;

  const top = categories.find((c) => c.key === picked);
  const rows = top && merchants.rows?.[month.key]?.[top.key];
  const payments = rows?.reduce((sum, r) => sum + r.payments, 0) ?? 0;
  const height = rowHeight(history, graph);

  return (
    <div
      // A row opening under a still cursor mustn't look picked.
      data-moved={moved || undefined}
      onPointerMove={(event) => (event.movementX || event.movementY) && setMoved(true)}
      className="group/list absolute -inset-x-2 bottom-0 text-footnote"
      style={{ top: LABEL_ROOM }}
    >
      {categories.map((c, i) => {
        const onTop = c === top;
        const hidden = top !== undefined && !onTop;
        const y = onTop ? 0 : i * height;
        return (
          <motion.button
            key={c.key}
            type="button"
            initial={{ opacity: 0, y }}
            animate={{ opacity: hidden ? 0 : 1, y }}
            transition={still ? { duration: 0 } : { ...GLIDE, opacity: { duration: 0.15 } }}
            inert={hidden}
            aria-expanded={onTop}
            aria-label={onTop ? `${c.category}, back to all categories` : undefined}
            onClick={() => streams.toggle(c.key)}
            className={cn(ROW, columnsOf(wide), "group/row", onTop && "z-10 font-medium")}
            style={{ height }}
          >
            <span className="flex min-w-0 items-center">
              <span className={cn("flex shrink-0 overflow-hidden transition-[width,opacity]", MOVE, onTop ? "w-5.5" : "w-0 opacity-0")}>
                <ArrowLeft className="size-3.5 shrink-0 transition-transform group-hover/row:-translate-x-0.5 motion-reduce:transition-none" aria-hidden />
              </span>
              <CategoryDot color={c.color} className="mr-2 size-2.5" />
              <span className="truncate">{c.category}</span>
            </span>
            {wide && (
              <span
                aria-hidden
                className={cn("block h-2 min-w-1 rounded-full transition-[width,opacity]", MOVE, onTop && "opacity-0")}
                style={{ width: `${(c.amount / (spent[0]?.amount ?? 1)) * 100}%`, backgroundColor: c.color }}
              />
            )}
            {wide && (
              <span className="text-right font-normal text-muted-foreground tabular-nums">
                {!onTop ? formatShare(c.amount / month.total) : payments > 0 && `${payments}×`}
              </span>
            )}
            <span className="text-right whitespace-nowrap tabular-nums">{formatWholePrice(c.amount, currency)}</span>
          </motion.button>
        );
      })}
      <AnimatePresence>
        {top && (
          <motion.div key={top.key} className="absolute inset-0" style={{ top: height }} exit={{ opacity: 0, transition: { duration: still ? 0 : 0.1 } }}>
            <span className="absolute inset-x-2 top-0 h-px bg-border" />
            {top.amount === 0 ? (
              <Note height={height}>
                Nothing spent in {month.name}
                {month.current && " yet"}.
              </Note>
            ) : rows ? (
              <MerchantList
                key={month.key}
                rows={rows}
                color={top.color}
                currency={currency}
                wide={wide}
                height={height}
                onOpen={(merchant) => onOpenMerchant(top.category, merchant)}
              />
            ) : merchants.failed ? (
              <Note height={height}>
                Couldn&apos;t load the details.
                <button type="button" onClick={merchants.retry} className="text-foreground underline underline-offset-2">
                  Try again
                </button>
              </Note>
            ) : (
              <Note height={height} late>
                Loading…
              </Note>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// late: only seen when it takes a while.
function Note({ height, late = false, children }: { height: number; late?: boolean; children: React.ReactNode }) {
  return (
    <p className={cn("flex items-center gap-2 pr-2 pl-7.5 text-muted-foreground", late && "animate-fade-in [animation-delay:400ms] [animation-fill-mode:both]")} style={{ height }}>
      {children}
    </p>
  );
}
