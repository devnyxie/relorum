"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { TODAY, addDays, shortDate, toISO } from "@/lib/domain";
import { CADENCE_PRESETS, formatInterval } from "@/lib/interval";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent } from "@/components/ui/popover";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { KIND_COPY, KIND_ORDER, money, parseAmount, type SketchDraft } from "./sketch-domain";
import { AmountInput, RangeInputs, kindTint } from "./sketch-fields";
import { saveSketch, useSketchDraft, type ConceptProps } from "./use-sketch-draft";
import { type ItemType } from "@/lib/domain";

type TokenKey = "name" | "kind" | "amount" | "cadence" | "range" | "date";
type Part = string | TokenKey;

const SENTENCES: Record<ItemType, Part[]> = {
  subscription: ["Track ", "name", ", a ", "kind", " that charges ", "amount", " ", "cadence", ". Next renewal ", "date", "."],
  obligation: ["Track ", "name", ", a ", "kind", " of ", "amount", " due ", "cadence", ". Next due ", "date", "."],
  consumable: ["Track ", "name", ", a ", "kind", ". One lasts ", "range", " and costs ", "amount", ". Last bought ", "date", "."],
  durable: ["Track ", "name", ", a ", "kind", ". It lasts ", "range", " and costs ", "amount", ". Last replaced ", "date", "."],
};

const KIND_NOUN: Record<ItemType, string> = {
  subscription: "subscription",
  obligation: "bill",
  consumable: "thing that runs out",
  durable: "thing that wears out",
};

const KIND_OPTIONS = KIND_ORDER.map((value) => ({ value, label: KIND_NOUN[value] }));

const TOKEN_LABEL: Record<TokenKey, string> = {
  name: "Name",
  kind: "Type",
  amount: "Amount",
  cadence: "Repeats",
  range: "Lasts about",
  date: "Date",
};

function tokenText(key: TokenKey, draft: SketchDraft): { text: string; empty: boolean } {
  switch (key) {
    case "name":
      return { text: draft.name.trim() || "name", empty: !draft.name.trim() };
    case "kind":
      return { text: KIND_NOUN[draft.kind], empty: false };
    case "amount": {
      const amount = parseAmount(draft.amount);
      return { text: amount == null ? "amount" : money(amount), empty: amount == null };
    }
    case "cadence":
      return { text: formatInterval(draft.intervalDays).toLowerCase(), empty: false };
    case "range":
      return { text: `${draft.rangeMin} to ${draft.rangeMax} days`, empty: false };
    case "date":
      return { text: shortDate(draft.date), empty: false };
  }
}

function quickDates(kind: ItemType): { label: string; offset: number }[] {
  return KIND_COPY[kind].shape === "cadence"
    ? [
        { label: "Tomorrow", offset: 1 },
        { label: "In a week", offset: 7 },
        { label: "In a month", offset: 30 },
      ]
    : [
        { label: "Today", offset: 0 },
        { label: "Last week", offset: -7 },
        { label: "A month ago", offset: -30 },
      ];
}

function TokenEditor({ token, draft, onChange, onKind }: { token: TokenKey; draft: SketchDraft; onChange: (patch: Partial<SketchDraft>) => void; onKind: (kind: ItemType) => void }) {
  switch (token) {
    case "name":
      return <Input aria-label="Name" autoFocus value={draft.name} onChange={(e) => onChange({ name: e.target.value })} />;
    case "kind":
      return <SegmentedControl ariaLabel="Type" value={draft.kind} options={KIND_OPTIONS} onChange={onKind} />;
    case "amount":
      return <AmountInput value={draft.amount} onChange={(amount) => onChange({ amount })} />;
    case "cadence":
      return (
        <div className="flex flex-wrap gap-2">
          {CADENCE_PRESETS.map((preset) => (
            <Button key={preset.value} variant={draft.intervalDays === preset.days ? "secondary" : "outline"} onClick={() => onChange({ intervalDays: preset.days })}>
              {preset.label}
            </Button>
          ))}
        </div>
      );
    case "range":
      return <RangeInputs idPrefix="sentence" draft={draft} onChange={onChange} />;
    case "date":
      return (
        <div className="flex flex-col gap-2">
          <Input aria-label="Date" type="date" value={draft.date} onChange={(e) => onChange({ date: e.target.value })} />
          <div className="flex flex-wrap gap-2">
            {quickDates(draft.kind).map(({ label, offset }) => (
              <Button key={label} variant="outline" onClick={() => onChange({ date: toISO(addDays(TODAY, offset)) })}>
                {label}
              </Button>
            ))}
          </div>
        </div>
      );
  }
}

export function ConceptSentence({ open, onOpenChange, anchor }: ConceptProps) {
  const { draft, patch, setKind, reset, ready } = useSketchDraft();
  const [active, setActive] = useState<TokenKey>("name");

  useEffect(() => {
    if (open) {
      reset();
      setActive("name");
    }
  }, [open, reset]);

  const save = () => {
    saveSketch("Sentence", draft);
    onOpenChange(false);
  };

  const changeKind = (kind: ItemType) => {
    setKind(kind);
    if (active === "cadence" || active === "range") setActive(KIND_COPY[kind].shape === "cadence" ? "cadence" : "range");
  };

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverContent anchor={anchor} align="start" sideOffset={8} className="w-[min(34rem,calc(100vw-2rem))] origin-(--transform-origin) rounded-xl p-5">
        <p className="text-title3 leading-[1.7] text-muted-foreground">
          {SENTENCES[draft.kind].map((part, i) => {
            if (!(["name", "kind", "amount", "cadence", "range", "date"] as const).includes(part as TokenKey)) return <span key={i}>{part}</span>;
            const key = part as TokenKey;
            const { text, empty } = tokenText(key, draft);
            return (
              <button
                key={i}
                type="button"
                aria-label={`${TOKEN_LABEL[key]}: ${text}. Press to edit.`}
                aria-pressed={active === key}
                onClick={() => setActive(key)}
                className={cn(
                  "rounded-md px-1.5 py-0.5 text-title3 text-foreground outline-none transition-colors active:scale-[0.97] focus-visible:ring-3 focus-visible:ring-ring/50",
                  empty && "text-faint",
                  active === key && "ring-2 ring-ring",
                )}
                style={{ backgroundColor: kindTint(draft.kind, active === key ? 22 : 12) }}
              >
                {text}
              </button>
            );
          })}
        </p>

        <div className="mt-4 min-h-24 border-t border-border pt-4">
          <p className="mb-2 text-caption2 font-medium tracking-wide text-faint uppercase">{TOKEN_LABEL[active]}</p>
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={active}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ type: "spring", bounce: 0, duration: 0.25 }}
            >
              <TokenEditor token={active} draft={draft} onChange={patch} onKind={changeKind} />
            </motion.div>
          </AnimatePresence>
        </div>

        <Button size="lg" className="mt-5 h-11 w-full bg-accent text-accent-foreground hover:bg-accent/90 active:scale-[0.98]" disabled={!ready} onClick={save}>
          Add item
        </Button>
      </PopoverContent>
    </Popover>
  );
}
