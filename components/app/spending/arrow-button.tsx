import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

export function ArrowButton({ side, label, disabled, onClick, className }: { side: "left" | "right"; label: string; disabled?: boolean; onClick: () => void; className?: string }) {
  const Icon = side === "left" ? ChevronLeft : ChevronRight;
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "flex size-9 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-raised hover:text-foreground disabled:pointer-events-none disabled:opacity-30",
        className,
      )}
    >
      <Icon className="size-4" aria-hidden />
    </button>
  );
}
