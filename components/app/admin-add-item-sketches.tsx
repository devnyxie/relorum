"use client";

import { useRef, useState } from "react";
import { MotionConfig } from "motion/react";
import { Button } from "@/components/ui/button";
import { ConceptKindCanvas } from "./add-item-sketches/concept-kind-canvas";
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
    id: "kind-canvas",
    name: "Kind canvas",
    thought: "Show me how this kind of thing behaves.",
    description:
      "The four types are live little instruments. Pick one and it grows into a timeline built for that kind, on its own scale. Following your bank draws the past charges on the same line.",
    surface: "Centered dialog",
    Component: ConceptKindCanvas,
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
            Four different ways to add an item, built from scratch. Nothing here saves, so try them freely.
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
