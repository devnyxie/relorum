// No outline - the track alone reads as the bar's extent, the same way the
// Balance card's allocation bar draws it (balance-allocation.tsx), so the
// two bars look like one family. Fill is var(--goals), goals' one identity
// color.
export function GoalProgressBar({
  progress,
  target,
  className = "h-1 w-full",
}: {
  progress: number;
  target: number;
  className?: string;
}) {
  const percent = target > 0 ? Math.max(0, Math.min(100, (progress / target) * 100)) : 0;
  return (
    <div
      className={`overflow-hidden rounded-full bg-foreground/10 ${className}`}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(percent)}
    >
      <div
        className="h-full rounded-full transition-[width] duration-300 motion-reduce:transition-none"
        style={{ width: `${percent}%`, backgroundColor: "var(--goals)" }}
      />
    </div>
  );
}
