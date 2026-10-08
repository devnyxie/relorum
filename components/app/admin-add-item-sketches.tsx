"use client";

import { useRef, useState } from "react";
import { MotionConfig } from "motion/react";
import { Button } from "@/components/ui/button";
import { ConceptKindCanvasV22, ConceptKindCanvasV23 } from "./add-item-sketches/concept-kind-canvas-bank-first";
import { ConceptKindMorph } from "./add-item-sketches/concept-kind-morph";
import { ConceptSentence } from "./add-item-sketches/concept-sentence";
import { ConceptTimelineCanvas } from "./add-item-sketches/concept-timeline-canvas";
import { type ConceptProps } from "./add-item-sketches/use-sketch-draft";

interface Concept {
  id: string;
  name: string;
  thought: string;
  description: string;
  surface: string;
  Component: (props: ConceptProps) => React.ReactNode;
}

const CONCEPTS: Concept[] = [
  {
    id: "kind-morph",
    name: "Kind morph",
    thought: "What kind of thing is this?",
    description:
      "Four plain-language tiles. The one you pick grows into a form that only asks what that kind needs, with the option to follow a bank payment, a category or a keyword instead.",
    surface: "Centered dialog",
    Component: ConceptKindMorph,
  },
  {
    id: "kind-canvas-v2-2",
    name: "Kind canvas v2.2",
    thought: "My bank already knows most of these.",
    description:
      "Bank-first: the payments your bank already found come first, and one tap fills in name, price, kind and dates. Describing it by kind stays below. A manual item links to a payment from one row instead of tabs, and category or keyword following is left to Trackers. Search grows with its results instead of scrolling in a box.",
    surface: "Centered dialog, sheet on phones",
    Component: ConceptKindCanvasV22,
  },
  {
    id: "kind-canvas-v2-3",
    name: "Kind canvas v2.3",
    thought: "How does this fit with everything else?",
    description:
      "v2.2 without the draggable timeline, which only re-edited what the readout already says. Instead, graphs that show what the readout can't: where a bill lands in your month next to the ones you already pay (drag it to spread them out), a linked payment's price history, and what it adds to your monthly total.",
    surface: "Centered dialog, sheet on phones",
    Component: ConceptKindCanvasV23,
  },
  {
    id: "timeline-canvas",
    name: "Timeline canvas",
    thought: "When does this land on my calendar?",
    description: "Name and amount up top, then twelve months to drag. Intervals snap to common cadences, and the dates are the form.",
    surface: "Bottom sheet",
    Component: ConceptTimelineCanvas,
  },
  {
    id: "sentence",
    name: "Sentence",
    thought: "Fill in the blanks.",
    description: "A sentence that rewrites itself per type. Tap any highlighted word to edit just that part.",
    surface: "Card anchored to the button",
    Component: ConceptSentence,
  },
];

function ConceptRow({ concept }: { concept: Concept }) {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);
  const { Component } = concept;

  return (
    <li className="flex flex-col gap-4 py-6 first:pt-0 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 max-w-xl flex-col gap-1.5">
        <div className="flex items-baseline gap-3">
          <h2 className="text-headline font-medium tracking-tight text-foreground">{concept.name}</h2>
          <span className="text-footnote text-faint">{concept.surface}</span>
        </div>
        <p className="text-callout text-foreground">{concept.thought}</p>
        <p className="text-footnote text-muted-foreground">{concept.description}</p>
      </div>
      <Button ref={anchor} variant="outline" size="lg" className="shrink-0 self-start sm:self-center" onClick={() => setOpen(true)}>
        Open sketch
      </Button>
      <Component open={open} onOpenChange={setOpen} anchor={anchor} />
    </li>
  );
}

export function AdminAddItemSketches() {
  return (
    <MotionConfig reducedMotion="user">
      <main className="relative flex min-w-0 flex-1 flex-col overflow-auto bg-background">
        <div className="flex shrink-0 items-center justify-between border-b border-border px-6 py-4">
          <h1 className="text-headline font-medium tracking-tight text-foreground">Add item sketches</h1>
        </div>

        <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 p-6 pb-24">
          <p className="text-callout text-muted-foreground">
            Five different ways to add an item, built from scratch. Nothing here saves, so try them freely.
          </p>
          <ul className="flex flex-col divide-y divide-border">
            {CONCEPTS.map((concept) => (
              <ConceptRow key={concept.id} concept={concept} />
            ))}
          </ul>
        </div>
      </main>
    </MotionConfig>
  );
}
