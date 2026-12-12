import type { Item } from "@/lib/domain";

// A predicted date from a placeholder cadence (server/items/enrich.go's
// PredictionConfidence), not a measurement. Routine for a new item, so it's
// small and muted rather than a warning.
export function EstimatedBadge({ item }: { item: Item }) {
  if (item.predictionConfidence !== "estimated") return null;
  return (
    <span
      title="Not enough history yet - this date is a rough guess, not a real schedule"
      className="ml-1.5 rounded-full bg-card px-1.5 py-0.5 text-caption2 font-medium text-faint"
    >
      est.
    </span>
  );
}
