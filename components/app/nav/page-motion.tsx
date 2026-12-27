"use client";

import { ViewTransition } from "react";

// Given to a phone link's `transitionTypes`: a step deeper, and a step back.
export const PUSH = ["page-push"];
export const POP = ["page-pop"];

// Slides pages over each other for links that say so; every other
// navigation just swaps them. Goes in a template, which remounts per page.
export function PageMotion({ children }: { children: React.ReactNode }) {
  return (
    <ViewTransition
      default="none"
      enter={{ "page-push": "page-push-in", "page-pop": "page-pop-in", default: "none" }}
      exit={{ "page-push": "page-push-out", "page-pop": "page-pop-out", default: "none" }}
    >
      {children}
    </ViewTransition>
  );
}
