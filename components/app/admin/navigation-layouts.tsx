"use client";

import { Check } from "lucide-react";
import { NAV_LAYOUT_IDS, NAV_LAYOUT_INFO, setNavLayout, useNavLayout, type NavLayoutId } from "@/lib/nav-layout";
import { cn } from "@/lib/utils";

export function AdminNavigationLayouts() {
  const current = useNavLayout();
  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-4 p-6 pb-24">
      <div>
        <h2 className="text-headline font-medium text-foreground">Navigation layout</h2>
        <p className="mt-1 text-footnote text-muted-foreground">
          Switches the whole app's navigation at once, on this device. Phone width always keeps the tab bar.
        </p>
      </div>
      <div role="radiogroup" aria-label="Navigation layout" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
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
                "group flex flex-col gap-3 rounded-xl border bg-card p-3 text-left transition-colors",
                selected ? "border-foreground/40 ring-1 ring-foreground/20" : "border-border hover:border-foreground/20",
              )}
            >
              <Schematic id={id} selected={selected} />
              <div className="flex flex-col gap-1 px-0.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-subhead font-medium text-foreground">{info.label}</span>
                  {selected && (
                    <span className="flex items-center gap-1 text-caption text-foreground">
                      <Check className="size-3.5" />
                      Active
                    </span>
                  )}
                </div>
                <span className="text-caption text-faint">{info.precedent}</span>
                <p className="text-footnote text-muted-foreground">{info.description}</p>
              </div>
            </button>
          );
        })}
      </div>
    </div>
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
      {id === "dock" && (
        <div className={cn(page, "relative flex-1")}>
          <div className={cn(nav, "absolute bottom-1.5 left-1/2 h-3 w-1/2 -translate-x-1/2 rounded-md")} />
        </div>
      )}
      {id === "rail" && (
        <div className="flex flex-1 gap-1.5">
          <div className={cn(nav, "w-[8%]")} />
          <div className={cn(nav, "w-1/5 opacity-50")} />
          <div className={cn(page, "flex-1")} />
        </div>
      )}
      {id === "drawer" && (
        <div className={cn(page, "relative flex flex-1 flex-col gap-1.5 p-1.5")}>
          <div className="flex items-center gap-1">
            <div className={cn(nav, "size-2.5")} />
            <div className={cn(pageHeader, "flex-1")} />
          </div>
          <div className={cn(nav, "absolute inset-y-0 left-0 w-1/3 opacity-0 transition-opacity group-hover:opacity-60")} />
        </div>
      )}
      {id === "breadcrumbs" && (
        <div className="flex flex-1 flex-col gap-1.5">
          <div className="flex h-3 items-center gap-1">
            <div className={cn(nav, "h-full w-3")} />
            <div className={cn(nav, "h-2 w-6")} />
            <div className={cn(nav, "h-2 w-8 opacity-60")} />
          </div>
          <div className={cn(page, "flex-1")} />
        </div>
      )}
    </div>
  );
}
