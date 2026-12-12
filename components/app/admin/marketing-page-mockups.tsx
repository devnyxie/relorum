"use client";

import { useState } from "react";
import { MotionConfig } from "motion/react";
import { cn } from "@/lib/utils";
import { LandingFrame, ShowcaseBody } from "./marketing-mockups/landing";
import { QuietBody } from "./marketing-mockups/quiet";

const CONCEPTS: { id: string; name: string; thought: string; page: React.ReactNode }[] = [
  {
    id: "reference",
    name: "Dusk",
    thought: "The reference, nearly 1:1: mono type, square cards, pill buttons.",
    page: (
      <LandingFrame look="reference">
        <ShowcaseBody look="reference" />
      </LandingFrame>
    ),
  },
  {
    id: "relorum",
    name: "Dusk · Relorum",
    thought: "Same layout and sky in our own skin: Geist, app type scale, rounded cards.",
    page: (
      <LandingFrame look="relorum">
        <ShowcaseBody look="relorum" />
      </LandingFrame>
    ),
  },
  {
    id: "quiet",
    name: "Dusk · Quiet",
    thought: "Same hero, then one feature per section beside a real app fragment, an independence note and the waitlist close.",
    page: (
      <LandingFrame look="relorum">
        <QuietBody />
      </LandingFrame>
    ),
  },
];

export function AdminMarketingPageMockups() {
  const [id, setId] = useState("quiet");
  const concept = CONCEPTS.find((c) => c.id === id)!;

  return (
    <MotionConfig reducedMotion="user">
      <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 p-6 pb-24">
        <p className="text-callout text-muted-foreground">
          Public landing page after the gradient + grain reference. Every version shares the Dusk hero; what follows it
          changes.
        </p>
        <div className="grid gap-2 sm:grid-cols-3">
          {CONCEPTS.map((c, i) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setId(c.id)}
              className={cn(
                "flex flex-col gap-0.5 rounded-xl px-3 py-2.5 text-left ring-1 transition-colors",
                c.id === id ? "bg-card ring-foreground/20" : "ring-foreground/8 hover:bg-card/60",
              )}
            >
              <span className="text-footnote text-faint">{i + 1}</span>
              <span className="text-callout font-medium text-foreground">{c.name}</span>
              <span className="text-footnote text-muted-foreground">{c.thought}</span>
            </button>
          ))}
        </div>
        <div key={concept.id}>{concept.page}</div>
      </div>
    </MotionConfig>
  );
}
