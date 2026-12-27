"use client";

import { motion, useReducedMotion } from "motion/react";
import { formatWholePrice } from "@/lib/domain";
import type { MerchantRow } from "@/lib/merchant-rows";
import { cn } from "@/lib/utils";
import { columnsOf, ROW } from "./list-row";
import { GLIDE } from "./use-glide";

interface MerchantListProps {
  rows: MerchantRow[];
  color: string;
  currency: string;
  wide: boolean;
  // Height of a row, in px.
  height: number;
  onOpen: (merchant: string | null) => void;
}

// Who a category's money went to, biggest first.
export function MerchantList({ rows, color, currency, wide, height, onOpen }: MerchantListProps) {
  const still = useReducedMotion();
  const most = Math.max(...rows.map((r) => r.amount));
  return rows.map((row, i) => (
    <motion.button
      key={row.folded ? "folded" : row.label}
      type="button"
      initial={still ? false : { opacity: 0, y: i * height - 8 }}
      animate={{ opacity: 1, y: i * height }}
      transition={still ? { duration: 0 } : { ...GLIDE, opacity: { duration: 0.2, delay: 0.08 + i * 0.02 } }}
      // The second click of a double-click on a category lands here.
      onClick={(event) => event.detail < 2 && onOpen(row.merchant)}
      className={cn(ROW, columnsOf(wide))}
      style={{ height }}
    >
      <span className={cn("truncate pl-5.5", row.merchant === null && "text-muted-foreground")}>{row.label}</span>
      {wide && (
        <motion.span
          aria-hidden
          className="block h-2 min-w-1 rounded-full"
          style={{ backgroundColor: color, opacity: row.folded ? 0.5 : 1 }}
          initial={still ? false : { width: 0 }}
          animate={{ width: `${(row.amount / most) * 100}%` }}
          transition={still ? { duration: 0 } : GLIDE}
        />
      )}
      {wide && <span className="text-right text-muted-foreground tabular-nums">{row.payments > 0 && `${row.payments}×`}</span>}
      <span className="text-right whitespace-nowrap tabular-nums">{formatWholePrice(row.amount, currency)}</span>
    </motion.button>
  ));
}
