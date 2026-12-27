"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { NAV, pageForPathname, type NavItem } from "./nav-items";

let lastTab: NavItem = NAV[0];

// The phone tab you're in. Settings isn't one: it opens over whichever tab
// you came from, which stays lit and is where its back link leads.
export function useCurrentTab(): NavItem {
  const page = pageForPathname(usePathname());
  const tab = NAV.find((item) => item.key === page);
  useEffect(() => {
    if (tab) lastTab = tab;
  }, [tab]);
  return tab ?? lastTab;
}
