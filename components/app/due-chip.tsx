import { Badge } from "@/components/ui/badge";
import { type DueChipTone, type Item, dueChip } from "@/lib/domain";
import { cn } from "@/lib/utils";

const TONE_VARIANT: Record<DueChipTone, React.ComponentProps<typeof Badge>["variant"]> = {
  overdue: "destructive",
  soon: "accent",
  far: "secondary",
};

export function DueChip({ item, className }: { item: Pick<Item, "predictedNext">; className?: string }) {
  const { label, tone } = dueChip(item);
  return (
    <Badge variant={TONE_VARIANT[tone]} className={cn("tabular-nums", className)}>
      {label}
    </Badge>
  );
}
