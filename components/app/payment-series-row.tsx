import { formatPrice, shortDate } from "@/lib/domain";
import type { PaymentSeries } from "@/lib/bank-api";
import { ItemIcon } from "./item-icon";

// Shared by add-item-series-picker.tsx (creation flow) and
// link-payment-modal.tsx (linking a payment to an already-existing item) -
// both pick a payment_series from the same shape of candidate list, so the
// row itself is identical between the two; only the surrounding picker
// (search, grouping, primary actions) differs per flow.
export function SeriesRow({ series: s, onSelect }: { series: PaymentSeries; onSelect: (series: PaymentSeries) => void }) {
  return (
    <button
      type="button"
      onClick={() => onSelect(s)}
      className="flex items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-footnote text-foreground transition-[background-color,transform] hover:bg-raised active:scale-[0.98]"
    >
      {/* category/type here are placeholders purely to satisfy ItemIcon's
          prop type - resolveItemIcon matches brand/keyword by name first,
          before ever consulting them, so a real name match (e.g. "Netflix")
          resolves correctly regardless; an unmatched name just falls
          through to the same harmless generic icon a never-logged manual
          item would show. */}
      <ItemIcon item={{ name: s.displayName, category: "Household", type: "obligation" }} size="sm" className="shrink-0" />
      <span className="min-w-0 flex-1 truncate">{s.displayName}</span>
      <span className="flex shrink-0 items-center gap-2 text-faint">
        <span>
          {s.occurrenceCount}× {shortDate(s.firstSeen)} – {shortDate(s.lastSeen)}
        </span>
        <span className="tabular-nums text-muted-foreground">
          {s.amountVaries ? "~" : ""}
          {formatPrice(s.amountMean, s.currency)}
        </span>
      </span>
    </button>
  );
}
