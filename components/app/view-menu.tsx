"use client";

import type { LucideIcon } from "lucide-react";
import { SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export interface ViewChoiceOption<T extends string> {
  value: T;
  label: string;
  Icon?: LucideIcon;
}

// How a page shows its list, behind the same button on every page that has a
// choice: set once, then out of the way. Holds one ViewChoice per setting.
export function ViewMenu({ children }: { children: React.ReactNode }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button variant="ghost" size="icon-lg" aria-label="View" title="View" className="shrink-0 rounded-full text-muted-foreground" />}
      >
        <SlidersHorizontal />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">{children}</DropdownMenuContent>
    </DropdownMenu>
  );
}

export function ViewChoice<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly ViewChoiceOption<T>[];
  onChange: (value: T) => void;
}) {
  return (
    <DropdownMenuRadioGroup value={value} onValueChange={(next) => onChange(next as T)}>
      <DropdownMenuLabel>{label}</DropdownMenuLabel>
      {options.map(({ value: option, label, Icon }) => (
        <DropdownMenuRadioItem key={option} value={option}>
          {Icon && <Icon className="text-muted-foreground" />}
          {label}
        </DropdownMenuRadioItem>
      ))}
    </DropdownMenuRadioGroup>
  );
}
