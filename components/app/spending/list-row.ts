import { longestMonth, type SpendingHistory } from "@/lib/spending-history";
import { MOST_MERCHANT_ROWS } from "@/lib/merchant-rows";
import { NAME_ROOM } from "./river";

// The least a finger can still tell apart in full-width rows.
const MIN_ROW = 28;
const MAX_ROW = 40;

// The least height of graph that `rows` fit beside. A long list may run on next to the month's name.
export const graphFor = (rows: number) => rows * MIN_ROW - NAME_ROOM;

// The same for every month and for merchants, so opening a category or another month moves only
// what changed. A category stands above its merchants, hence the one more.
export const rowHeight = (history: SpendingHistory, graph: number) =>
  Math.min(MAX_ROW, Math.max(MIN_ROW, Math.floor(graph / Math.max(longestMonth(history), MOST_MERCHANT_ROWS + 1))));

export const ROW = "absolute inset-x-0 top-0 grid items-center rounded-lg px-2 text-left text-foreground transition-colors group-data-moved/list:hover:bg-raised";

// Name, bar, share or count, amount; a narrow list has the name and the amount.
export const columnsOf = (wide: boolean) =>
  wide ? "grid-cols-[10rem_minmax(0,1fr)_2.5rem_minmax(4.5rem,auto)] gap-x-3" : "grid-cols-[minmax(0,1fr)_auto] gap-x-2";
