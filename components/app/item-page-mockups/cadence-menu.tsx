"use client";

import { ChevronsUpDown } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { CADENCE_OPTIONS, type MockApi, cadenceOf } from "./mock-item";

// The cadence as plain text that opens a menu: reads like the value beside
// it instead of a form control sitting in a card.
export function CadenceMenu({ api, className, align = "end" }: { api: MockApi; className?: string; align?: "start" | "end" }) {
  const { item } = api;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <button
            type="button"
            className={cn("inline-flex items-center gap-1 rounded-md text-foreground hover:text-accent", className)}
          />
        }
      >
        {cadenceOf(item).word}
        <ChevronsUpDown className="size-3 text-faint" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align={align}>
        <DropdownMenuRadioGroup value={String(item.intervalDays)} onValueChange={(v) => api.setInterval(Number(v))}>
          {CADENCE_OPTIONS.map((o) => (
            <DropdownMenuRadioItem key={o.days} value={String(o.days)}>
              {o.label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
