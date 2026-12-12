"use client";

import { useState } from "react";
import { MotionConfig } from "motion/react";
import { ChevronRight, Link2, MoreHorizontal, Pin, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { cn } from "@/lib/utils";
import { type MockApi, SAMPLES, useMockItem } from "../item-page-mockups/mock-item";
import { ConceptBento } from "../item-page-mockups/concept-bento";
import { ConceptHealth } from "../item-page-mockups/concept-health";
import { ConceptHealthV2 } from "../item-page-mockups/concept-health-v2";
import { ConceptHealthV3 } from "../item-page-mockups/concept-health-v3";
import { ConceptHealthV4 } from "../item-page-mockups/concept-health-v4";
import { FOURTH_CARDS } from "../item-page-mockups/fourth-cards";
import { ConceptSummary } from "../item-page-mockups/concept-summary";

const CONCEPTS: {
  id: string;
  name: string;
  thought: string;
  description: string;
  Component: (props: { api: MockApi; variant?: string }) => React.ReactNode;
  // Alternatives for one part of the concept, picked below its description.
  variants?: { label: string; options: { id: string; label: string }[] };
}[] = [
  {
    id: "summary",
    name: "Summary",
    thought: "The parts you liked, together.",
    description:
      "Separate layouts per device. Phone: Stack's centred identity with four round actions (Cancelled is a neutral peer of Log), then Health's metric cards and Bento-style payment and option tiles. Desktop: a compact header with one Log button, cards in the main column, settings tiles in a side rail, where Cancel sits under Subscription.",
    Component: ConceptSummary,
  },
  {
    id: "health",
    name: "Health",
    thought: "Show me each number with its trend.",
    description:
      "Apple Health Summary: one metric per card, each with a small chart. With no data a card says so in place instead of disappearing. Lists and options follow as grouped rows.",
    Component: ConceptHealth,
  },
  {
    id: "health-v2",
    name: "Health v2",
    thought: "Health, with smoother lists.",
    description:
      "Health v1's width and metric cards. Small Log / Mark cancelled / Delete buttons on desktop, the centred identity with round actions on a phone. Repeats as 'Every [n] [unit]', a full-width notes field, and a muted history last.",
    Component: ConceptHealthV2,
  },
  {
    id: "health-v3",
    name: "Health v3",
    thought: "v2, with everything it was missing.",
    description:
      "v2 plus one muted Details list: Repeats (presets, with Custom… revealing a count and a unit), Paid from with merchant, Show on Calendar, Status with paid-until, Tags and Tracking since. Cancel is a text button. The Highlight card is replaced by a real number; pick one of five below.",
    Component: ConceptHealthV3,
    variants: { label: "Fourth card", options: FOURTH_CARDS.map((c) => ({ id: c.id, label: c.label })) },
  },
  {
    id: "health-v4",
    name: "Health v4",
    thought: "Two cards, and cancelled means cancelled.",
    description:
      "v3 with two cards: money (price, per year, paid this year with month bars) and time (next renewal). No Status row: a cancelled item gets a banner with Resubscribe, and its numbers, details and history go grey. Notes stay editable.",
    Component: ConceptHealthV4,
  },
  {
    id: "bento",
    name: "Bento",
    thought: "Give me the numbers at a glance.",
    description:
      "iOS-widget tiles that all share one anatomy (label, value, detail), so sizes can't drift. Payments get a price-history chart, and the empty state previews the bars to come.",
    Component: ConceptBento,
  },
];

export function AdminItemPageMockups() {
  const [sampleId, setSampleId] = useState(SAMPLES[0].id);
  const [conceptId, setConceptId] = useState(CONCEPTS[0].id);
  const [device, setDevice] = useState<Device>("phone");
  const [variant, setVariant] = useState<string | undefined>();
  const sample = SAMPLES.find((s) => s.id === sampleId)!;
  const concept = CONCEPTS.find((c) => c.id === conceptId)!;

  return (
    <MotionConfig reducedMotion="user">
      <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 p-6 pb-24">
        <div className="flex flex-col gap-4">
          <p className="text-callout text-muted-foreground">
            Six directions for the item page. Summary combines the parts you liked. Switch the sample to compare
            monthly, yearly, empty and cancelled. Nothing here saves.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <div className="w-44">
              <SegmentedControl
                ariaLabel="Preview size"
                value={device}
                options={[
                  { value: "phone", label: "Phone" },
                  { value: "desktop", label: "Desktop" },
                ]}
                onChange={setDevice}
              />
            </div>
            <div className="min-w-0 flex-1">
            <SegmentedControl
              ariaLabel="Sample item"
              value={sampleId}
              options={SAMPLES.map((s) => ({ value: s.id, label: s.label }))}
              onChange={setSampleId}
            />
            </div>
          </div>
        </div>

        <div className="grid gap-2 sm:grid-cols-6">
          {CONCEPTS.map((c, i) => (
            <button
              key={c.id}
              type="button"
              onClick={() => {
                setConceptId(c.id);
                setVariant(undefined);
              }}
              className={cn(
                "flex flex-col gap-0.5 rounded-xl px-3 py-2.5 text-left ring-1 transition-colors",
                c.id === conceptId ? "bg-card ring-foreground/20" : "ring-foreground/8 hover:bg-card/60",
              )}
            >
              <span className="text-footnote text-faint">{i + 1}</span>
              <span className="text-callout font-medium text-foreground">{c.name}</span>
              <span className="text-footnote text-muted-foreground">{c.thought}</span>
            </button>
          ))}
        </div>
        <p className="max-w-3xl text-footnote text-muted-foreground">{concept.description}</p>
        {concept.variants && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-footnote text-muted-foreground">{concept.variants.label}</span>
            {concept.variants.options.map((o, i) => {
              const active = (variant ?? concept.variants!.options[0].id) === o.id;
              return (
                <button
                  key={o.id}
                  type="button"
                  onClick={() => setVariant(o.id)}
                  className={cn(
                    "h-7 rounded-full px-3 text-footnote ring-1 transition-colors",
                    active ? "bg-card text-foreground ring-foreground/20" : "text-muted-foreground ring-foreground/8 hover:text-foreground",
                  )}
                >
                  {i + 1}. {o.label}
                </button>
              );
            })}
          </div>
        )}

        <Frame name={sample.item.name} device={device}>
          <ConceptHost key={`${concept.id}-${sample.id}`} Component={concept.Component} sample={sample.item} variant={variant} />
        </Frame>
      </div>
    </MotionConfig>
  );
}

function ConceptHost({
  Component,
  sample,
  variant,
}: {
  Component: (props: { api: MockApi; variant?: string }) => React.ReactNode;
  variant?: string;
  sample: (typeof SAMPLES)[number]["item"];
}) {
  const api = useMockItem(sample);
  return <Component api={api} variant={variant} />;
}

type Device = "phone" | "desktop";

// Stands in for the app's page chrome: the same toolbar for every concept,
// with Delete in the menu, away from anything else. It's a size container,
// so concepts lay out by the frame's width (@-variants), not the window's.
function Frame({ name, device, children }: { name: string; device: Device; children: React.ReactNode }) {
  return (
    <div
      className={cn(
        "@container flex flex-col overflow-hidden bg-background ring-1 ring-foreground/10",
        device === "phone" ? "mx-auto h-[52rem] w-[390px] rounded-[2.5rem]" : "min-h-[44rem] rounded-2xl",
      )}
    >
      <div className="flex h-12 shrink-0 items-center justify-between border-b border-border px-4">
        <nav className="flex items-center gap-1.5 text-footnote text-muted-foreground">
          Tracked
          <ChevronRight className="size-3 text-faint" />
          <span className="text-foreground">{name}</span>
        </nav>
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="icon" aria-label="Pin to sidebar" className="text-muted-foreground">
            <Pin />
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button variant="ghost" size="icon" aria-label="More" />}>
              <MoreHorizontal />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem>
                <Link2 />
                Copy link
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive">
                <Trash2 />
                Delete item
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">{children}</div>
    </div>
  );
}
