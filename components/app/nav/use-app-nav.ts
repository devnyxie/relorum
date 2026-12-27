"use client";

import { usePathname } from "next/navigation";
import { useAppState } from "@/lib/app-state";
import { useAuth } from "@/lib/auth-context";
import { pageForPathname } from "@/lib/nav-items";
import { settingsGroupsFor, settingsHref } from "@/lib/settings-sections";
import { useTrackedGroup } from "@/lib/tracked-sidebar";

// Everything a navigation layout shows or does, so every layout offers the
// same destinations and actions and only their arrangement differs.
export function useAppNav() {
  const { items, routeItem, setPinned, setAddOpen, palette } = useAppState();
  const { user } = useAuth();
  const pathname = usePathname();
  const currentPage = pageForPathname(pathname);
  const tracked = useTrackedGroup(items, currentPage);

  const settings = settingsGroupsFor(user?.role).map(({ id, label, sections }) => ({
    id,
    label,
    links: sections.map((section) => {
      const href = settingsHref(section.slug);
      return { ...section, href, active: pathname.startsWith(href) };
    }),
  }));

  return {
    currentPage,
    activeItem: routeItem,
    tracked,
    settings,
    // Same on every page: the add window, which offers wishes too.
    add: { label: "Add", run: () => setAddOpen(true) },
    openPalette: () => palette.setOpen(true),
    unpin: (id: string) => setPinned(id, false),
  };
}

export type AppNav = ReturnType<typeof useAppNav>;
