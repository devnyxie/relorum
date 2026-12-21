"use client";

import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export interface ViewOption<T extends string> {
  value: T;
  label: string;
  Icon: LucideIcon;
}

// How a page shows its list: a pill of icon segments in the page header.
export function ViewToggle<T extends string>({
  value,
  options,
  onChange,
  className,
}: {
  value: T;
  options: readonly ViewOption<T>[];
  onChange: (value: T) => void;
  className?: string;
}) {
  return (
    <div role="group" aria-label="View" className={cn("flex items-center rounded-full border border-border p-0.5", className)}>
      {options.map(({ value: option, label, Icon }) => (
        <button
          key={option}
          type="button"
          aria-label={label}
          title={label}
          aria-pressed={value === option}
          onClick={() => onChange(option)}
          className={cn(
            "rounded-full p-1.5 transition-colors",
            value === option ? "bg-raised text-foreground" : "text-muted-foreground hover:text-foreground",
          )}
        >
          <Icon className="size-3.5" />
        </button>
      ))}
    </div>
  );
}
