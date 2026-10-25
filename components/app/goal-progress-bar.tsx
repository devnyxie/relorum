import { cn } from "@/lib/utils";
import { ProgressTrack } from "./detail-layout";

export type BarSegment = { amount: number; color: string };

// Fill is var(--goals), goals' one identity color. With segments (each
// account's share, in the goal's currency, in its account's color) the
// fill splits by account.
export function GoalProgressBar({
  progress,
  target,
  segments,
  className = "h-1",
}: {
  progress: number;
  target: number;
  segments?: BarSegment[];
  className?: string;
}) {
  if (!segments || segments.length < 2 || target <= 0) {
    return <ProgressTrack percent={target > 0 ? (progress / target) * 100 : 0} color="var(--goals)" className={className} />;
  }
  const scale = Math.min(1, target / Math.max(progress, target));
  return (
    <div
      className={cn("flex w-full gap-px overflow-hidden rounded-full bg-foreground/10", className)}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(Math.min(100, (progress / target) * 100))}
    >
      {segments.map((s, i) => (
        <div
          key={i}
          className="h-full transition-[width] duration-500"
          style={{ width: `${(Math.max(0, s.amount) / target) * 100 * scale}%`, backgroundColor: s.color }}
        />
      ))}
    </div>
  );
}
