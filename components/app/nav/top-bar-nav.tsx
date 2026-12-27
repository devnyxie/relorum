"use client";

import Link from "next/link";
import { motion } from "motion/react";
import type { LucideIcon } from "lucide-react";
import { DESTINATIONS } from "@/lib/nav-items";
import { cn } from "@/lib/utils";
import {
  NavigationMenu,
  NavigationMenuItem,
  NavigationMenuLink,
  NavigationMenuList,
} from "@/components/ui/navigation-menu";
import { AddButton, BrandMark, SearchField } from "./nav-parts";
import { TopBarAccount } from "./account-menu";
import { useAppNav } from "./use-app-nav";

const TAB =
  "relative flex h-full items-center gap-1.5 rounded-none bg-transparent px-3 py-0 text-footnote font-normal transition-colors outline-none hover:bg-transparent focus:bg-transparent focus-visible:ring-0 data-active:bg-transparent";

function TabLabel({
  icon: Icon,
  label,
  active,
}: {
  icon: LucideIcon;
  label: string;
  active: boolean;
}) {
  return (
    <>
      <Icon className="size-4" />
      {label}
      {active && (
        <motion.span
          layoutId="top-bar-underline"
          transition={{ type: "spring", bounce: 0.15, duration: 0.4 }}
          className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-foreground"
        />
      )}
    </>
  );
}

function tabTone(active: boolean) {
  return active
    ? "text-foreground"
    : "text-muted-foreground hover:text-foreground";
}

export function TopBarNav() {
  const nav = useAppNav();
  return (
    <header className="relative z-(--z-nav) flex h-12 shrink-0 items-center gap-5 border-b border-border bg-surface px-4">
      <BrandMark withName />
      <NavigationMenu
        aria-label="Primary"
        className="h-full max-w-none flex-none"
      >
        <NavigationMenuList className="h-full items-stretch">
          {DESTINATIONS.map(({ key, label, icon, href }) => {
            const active = nav.currentPage === key;
            return (
              <NavigationMenuItem key={key} className="flex">
                <NavigationMenuLink
                  active={active}
                  aria-current={active ? "page" : undefined}
                  render={<Link href={href} />}
                  className={cn(TAB, tabTone(active))}
                >
                  <TabLabel icon={icon} label={label} active={active} />
                </NavigationMenuLink>
              </NavigationMenuItem>
            );
          })}
        </NavigationMenuList>
      </NavigationMenu>
      <div className="ml-auto flex items-center gap-2">
        <SearchField onClick={nav.openPalette} className="w-56" />
        <AddButton label={nav.add.label} onClick={nav.add.run} />
        <TopBarAccount />
      </div>
    </header>
  );
}
