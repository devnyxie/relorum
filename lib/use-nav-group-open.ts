"use client";

import { useState } from "react";
import type { Page } from "./nav-items";

// A sidebar group is open while you're inside its section. Every switch to
// another section resets it to that rule; a manual fold lasts until then.
export function useNavGroupOpen(currentPage: Page, groupPage: Page) {
  const inside = currentPage === groupPage;
  const [open, setOpen] = useState(inside);
  const [visitPage, setVisitPage] = useState(currentPage);
  if (currentPage !== visitPage) {
    setVisitPage(currentPage);
    setOpen(inside);
  }
  return [open, setOpen] as const;
}
