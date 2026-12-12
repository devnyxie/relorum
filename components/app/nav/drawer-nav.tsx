"use client";

import { useState } from "react";
import { Menu, Sparkles } from "lucide-react";
import { NAV } from "@/lib/nav-items";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Drawer, DrawerContent, DrawerTitle } from "@/components/ui/drawer";
import { Separator } from "@/components/ui/separator";
import { IconTooltip } from "@/components/ui/tooltip";
import { ItemIcon } from "@/components/app/item-icon";
import { AddButton, BrandMark, NavRow, NavSectionLabel, SearchField } from "./nav-parts";
import { useReleaseNotes } from "./release-notes";
import { useAppNav } from "./use-app-nav";

// Leads each page's header; the whole navigation slides in from the left.
export function DrawerNav({ className }: { className?: string }) {
  const [open, setOpen] = useState(false);
  const nav = useAppNav();
  const notes = useReleaseNotes();
  const close = () => setOpen(false);
  const then = (action: () => void) => () => {
    close();
    action();
  };

  return (
    <div className={cn("flex shrink-0 items-center gap-2", className)}>
      {notes.dialog}
      <IconTooltip
        label="Menu"
        side="bottom"
        render={
          <Button
            variant="ghost"
            size="icon"
            aria-label="Open navigation"
            aria-expanded={open}
            onClick={() => setOpen(true)}
            className="relative text-muted-foreground hover:text-foreground"
          />
        }
      >
        <Menu />
        {notes.unseen && <span aria-hidden className="absolute top-1.5 right-1.5 size-1.5 rounded-full bg-accent" />}
      </IconTooltip>
      <Separator orientation="vertical" className="data-vertical:h-4 data-vertical:self-center" />

      <Drawer open={open} onOpenChange={setOpen} swipeDirection="left">
        <DrawerContent className="data-[swipe-axis=x]:sm:[--drawer-content-width:18rem]">
          <DrawerTitle className="sr-only">Navigation</DrawerTitle>
          <div className="flex h-full flex-col overflow-y-auto px-3 pt-4 pb-3">
            <div className="flex items-center gap-2 px-1">
              <BrandMark withName className="flex-1" />
            </div>
            <div className="mt-4 flex items-center gap-2">
              <SearchField onClick={then(nav.openPalette)} className="flex-1" />
              <AddButton onClick={then(nav.openAdd)} />
            </div>

            <ul className="mt-4 flex flex-col gap-0.5">
              {NAV.map(({ key, label, icon: Icon, href }) => (
                <NavRow
                  key={key}
                  href={href}
                  label={label}
                  icon={<Icon className="size-4 shrink-0" />}
                  active={nav.currentPage === key && !nav.activeItem}
                  onNavigate={close}
                />
              ))}
            </ul>

            {nav.tracked.pinned.length > 0 && (
              <>
                <NavSectionLabel>Pinned</NavSectionLabel>
                <ul className="flex flex-col gap-0.5">
                  {nav.tracked.pinned.map((item) => (
                    <NavRow
                      key={item.id}
                      href={`/tracked/${item.id}`}
                      label={item.name}
                      icon={<ItemIcon item={item} size="sm" />}
                      active={nav.activeItem?.id === item.id}
                      onNavigate={close}
                    />
                  ))}
                </ul>
              </>
            )}

            <NavSectionLabel>Settings</NavSectionLabel>
            <ul className="flex flex-col gap-0.5">
              {nav.settings.map(({ slug, label, icon: Icon, href, active }) => (
                <NavRow key={slug} href={href} label={label} icon={<Icon className="size-4 shrink-0" />} active={active} onNavigate={close} />
              ))}
            </ul>

            <button
              type="button"
              onClick={then(notes.show)}
              className="mt-auto flex items-center gap-2 rounded-md px-2 pt-6 pb-1.5 text-caption text-faint transition-colors hover:text-muted-foreground"
            >
              <Sparkles className="size-3.5" />
              {notes.label}
              {notes.unseen && <span aria-hidden className="size-1.5 rounded-full bg-accent" />}
            </button>
          </div>
        </DrawerContent>
      </Drawer>
    </div>
  );
}
