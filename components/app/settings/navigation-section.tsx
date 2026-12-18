"use client";

import { Check } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { NAV_LAYOUT_IDS, NAV_LAYOUT_INFO, setNavLayout, useNavLayout, type NavLayoutId } from "@/lib/nav-layout";
import { cn } from "@/lib/utils";
import { SettingsSection } from "./settings-list";

// Saved on this device, not the account: each screen can have its own.
export function NavigationSection() {
  const current = useNavLayout();
  return (
    <SettingsSection title="Navigation" description="On this device. Phone width always keeps the tab bar.">
      <div role="radiogroup" aria-label="Navigation layout" className="grid grid-cols-2 gap-3 p-3">
        {NAV_LAYOUT_IDS.map((id) => {
          const info = NAV_LAYOUT_INFO[id];
          const selected = id === current;
          return (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => setNavLayout(id)}
              className={cn(
                "group flex flex-col gap-2 rounded-lg border bg-background p-2 text-left transition-colors",
                selected ? "border-foreground/40 ring-1 ring-foreground/20" : "border-border hover:border-foreground/20",
              )}
            >
              <Schematic id={id} selected={selected} />
              <div className="flex items-center justify-between gap-2 px-0.5">
                <span className="flex items-center gap-1.5 text-footnote font-medium text-foreground">
                  {info.label}
                  {info.legacy && <Badge variant="secondary">Legacy</Badge>}
                </span>
                {selected && <Check className="size-3.5 text-foreground" aria-label="Active" />}
              </div>
            </button>
          );
        })}
      </div>
    </SettingsSection>
  );
}

// A thumbnail of where each layout puts navigation (strong) around the page (faint).
function Schematic({ id, selected }: { id: NavLayoutId; selected: boolean }) {
  const nav = cn("rounded-[3px] transition-colors", selected ? "bg-accent/70" : "bg-muted-foreground/30 group-hover:bg-muted-foreground/45");
  const page = "rounded-[3px] bg-muted/70";
  const pageHeader = "h-2.5 rounded-[3px] bg-muted-foreground/15";

  return (
    <div aria-hidden className="flex aspect-[16/9] w-full overflow-hidden rounded-lg border border-border bg-background p-1.5">
      {id === "sidebar" && (
        <div className="flex flex-1 gap-1.5">
          <div className={cn(nav, "w-1/4")} />
          <div className={cn(page, "flex flex-1 flex-col gap-1.5 p-1.5")}>
            <div className={pageHeader} />
          </div>
        </div>
      )}
      {id === "top-bar" && (
        <div className="flex flex-1 flex-col gap-1.5">
          <div className={cn(nav, "h-3")} />
          <div className={cn(page, "flex-1")} />
        </div>
      )}
    </div>
  );
}
