import { useEffect } from "react";

// Only one of the expenses charts should show its tooltip at a time -
// on mobile, tapping a bar leaves that chart's Recharts-internal `active`
// state true indefinitely (there's no "tap elsewhere to dismiss" the way
// hover has a natural mouseleave), so tapping a second chart previously left
// both tooltips visible at once. Each chart's tooltip content reports here
// when it becomes active and checks before rendering, rather than trusting
// its own `active` prop alone.
export type ChartId = "trend" | "balance";

export interface TooltipActivation {
  activeChartId: ChartId | null;
  onActivate: (id: ChartId | null) => void;
}

export function useTooltipActivation(
  chartId: ChartId,
  active: boolean | undefined,
  { activeChartId, onActivate }: TooltipActivation,
): boolean {
  useEffect(() => {
    if (active) {
      if (activeChartId !== chartId) onActivate(chartId);
    } else if (activeChartId === chartId) {
      onActivate(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, chartId]);
  return Boolean(active) && activeChartId === chartId;
}
