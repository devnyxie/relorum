import { CloudOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";

// Shown when a load actually failed (offline, server down). Without it the
// failure fell through to the first-run empty state - "Add your first item",
// "No expenses yet" - which told people with data that it was gone.
export function LoadError({
  title = "Couldn't load this",
  onRetry,
  className,
}: {
  title?: string;
  onRetry: () => void;
  className?: string;
}) {
  return (
    <Empty className={className}>
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <CloudOff />
        </EmptyMedia>
        <EmptyTitle>{title}</EmptyTitle>
        <EmptyDescription>Check your connection and try again. Nothing was lost.</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button className="h-11" onClick={onRetry}>
          Try again
        </Button>
      </EmptyContent>
    </Empty>
  );
}
