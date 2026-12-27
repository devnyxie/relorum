import { formatWholePrice } from "@/lib/domain";
import type { SpendingMonth } from "@/lib/spending-history";
import { cn } from "@/lib/utils";
import { River, stageHeight } from "./river";
import type { SideScroll } from "./use-side-scroll";
import type { Streams } from "./use-streams";

interface RiverStripProps {
  months: SpendingMonth[];
  streams: Streams;
  currency: string;
  step: number;
  height: number;
  scroll: SideScroll;
  // The month taken out, and how far the others have moved to the sides.
  parting: { index: number; left: number; right: number; fade: number } | null;
  onOpen: (index: number) => void;
}

// The scrolling river. It stays put while a month is open, so closing lands where you were.
export function RiverStrip({ months, streams, currency, step, height, scroll, parting, onOpen }: RiverStripProps) {
  const { ref, measure, dragClass } = scroll;
  // Nothing to draw until it's measured.
  const river = step > 0 && <River months={months} layers={streams.layers} amounts={streams.amounts} currency={currency} step={step} height={height} />;
  return (
    <div
      ref={ref}
      role="group"
      aria-label="Spending by month"
      inert={parting !== null}
      onScroll={measure}
      className={cn(
        "overflow-y-hidden overscroll-x-contain [scrollbar-width:none] motion-safe:scroll-smooth",
        parting ? "overflow-x-hidden" : "overflow-x-auto",
        dragClass,
      )}
    >
      <div className="relative overflow-hidden" style={{ width: months.length * step, height: stageHeight(height) }}>
        {parting ? (
          <>
            <Stretch from={0} to={parting.index} step={step} shift={-parting.left} fade={parting.fade}>
              {river}
            </Stretch>
            <Stretch from={parting.index + 1} to={months.length} step={step} shift={parting.right} fade={parting.fade}>
              {river}
            </Stretch>
          </>
        ) : (
          river
        )}
        {/* Kept while a month is open: a new one under the cursor would flash its hover fill. */}
        {months.map((m, i) => (
          <button
            key={m.key}
            type="button"
            data-month
            aria-label={`${m.current ? `${m.name} so far` : m.name}, ${formatWholePrice(streams.amounts[i], currency)}`}
            onClick={() => onOpen(i)}
            className="absolute inset-y-0 rounded-lg transition-colors hover:bg-foreground/5"
            style={{ left: i * step, width: step }}
          />
        ))}
      </div>
    </div>
  );
}

function Stretch({ from, to, step, shift, fade, children }: { from: number; to: number; step: number; shift: number; fade: number; children: React.ReactNode }) {
  return (
    <div className="absolute inset-y-0 overflow-hidden" style={{ left: from * step, width: (to - from) * step, transform: `translateX(${shift}px)`, opacity: fade }}>
      <div style={{ marginLeft: -from * step }}>{children}</div>
    </div>
  );
}
