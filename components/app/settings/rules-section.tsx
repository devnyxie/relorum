"use client";

import { useCallback, useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ChevronRight, Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogBody, DialogClose, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { LoadError } from "@/components/app/load-error";
import { formatPrice } from "@/lib/domain";
import { EDITABLE_CATEGORIES } from "@/lib/expense-categories";
import { deleteLabelRule, fetchLabelRules, updateLabelRule, type LabelRule } from "@/lib/labels-api";
import { saveWithFeedback } from "@/lib/save";
import { SettingsLoading, SettingsSection } from "./settings-list";

// Which payments a rule follows, in words.
function reach(rule: LabelRule): string {
  const amount =
    rule.amount_min !== null && rule.amount_max !== null && rule.currency
      ? rule.amount_min === rule.amount_max
        ? `at ${formatPrice(rule.amount_min, rule.currency)}`
        : `${formatPrice(rule.amount_min, rule.currency)} – ${formatPrice(rule.amount_max, rule.currency)}`
      : "any amount";
  return [rule.direction === "CRDT" ? "Money in" : null, amount, rule.account ? `on ${rule.account}` : "every account"]
    .filter(Boolean)
    .join(" · ");
}

function label(rule: LabelRule): string {
  return [rule.title && `“${rule.title}”`, rule.category].filter(Boolean).join(" · ");
}

// Settings' list of the rules that name and categorize a payee's new
// payments. They're made from a transaction ("Label new payments this way
// too"); here they're edited or deleted. ?rule= opens one.
export function RulesSection() {
  const [rules, setRules] = useState<LabelRule[] | null>(null);
  const [failed, setFailed] = useState(false);
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const openId = params.get("rule");
  const open = rules?.find((r) => r.id === openId) ?? null;
  const setOpen = (id: string | null) => router.replace(id ? `${pathname}?rule=${encodeURIComponent(id)}` : pathname);

  const load = useCallback(() => {
    fetchLabelRules()
      .then((r) => {
        setRules(r);
        setFailed(false);
      })
      .catch(() => setFailed(true));
  }, []);
  useEffect(load, [load]);

  if (failed) return <LoadError title="Couldn't load your rules" onRetry={load} />;

  return (
    <>
      <SettingsSection
        title="Your rules"
        description="Each one names and categorizes a payee's payments as they arrive. Make one by renaming a payment and choosing “Label new payments this way too”."
      >
        {rules === null && <SettingsLoading />}
        {rules?.length === 0 && <p className="text-footnote text-muted-foreground">No rules yet.</p>}
        {rules?.map((rule) => (
          <button
            key={rule.id}
            type="button"
            onClick={() => setOpen(rule.id)}
            className="flex w-full items-center gap-3 text-left outline-none transition-colors hover:bg-raised focus-visible:bg-raised"
          >
            <span className="min-w-0 flex-1">
              <span className="block truncate text-callout text-foreground">{rule.payee || "Unnamed payee"}</span>
              <span className="block truncate text-caption text-muted-foreground">{reach(rule)}</span>
            </span>
            <span className="min-w-0 max-w-[45%] text-right">
              <span className="block truncate text-footnote text-foreground">{label(rule)}</span>
              <span className="block text-caption tabular-nums text-muted-foreground">
                {rule.payments} {rule.payments === 1 ? "payment" : "payments"}
              </span>
            </span>
            <ChevronRight className="size-4 shrink-0 text-faint" aria-hidden />
          </button>
        ))}
      </SettingsSection>
      <Dialog open={open !== null} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent>
          {open && (
            <RuleForm
              key={open.id}
              rule={open}
              onDone={() => {
                setOpen(null);
                load();
              }}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

const LEAVE = "";

function RuleForm({ rule, onDone }: { rule: LabelRule; onDone: () => void }) {
  const [title, setTitle] = useState(rule.title ?? "");
  const [category, setCategory] = useState(rule.category ?? LEAVE);
  const [keep, setKeep] = useState(false);
  const [busy, setBusy] = useState(false);
  const empty = title.trim() === "" && category === LEAVE;

  async function run(work: () => Promise<unknown>) {
    setBusy(true);
    const done = await saveWithFeedback(work);
    setBusy(false);
    if (done) onDone();
  }

  return (
    <form
      className="flex flex-col"
      onSubmit={(e) => {
        e.preventDefault();
        void run(() =>
          updateLabelRule(rule.id, { title: title.trim() || null, category: category === LEAVE ? null : category }),
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>{rule.payee || "Rule"}</DialogTitle>
        <DialogClose>
          <X className="size-4" />
        </DialogClose>
      </DialogHeader>
      <DialogBody>
        <p className="text-caption text-muted-foreground">{reach(rule)}</p>
        <label className="flex flex-col gap-1.5 text-caption text-muted-foreground">
          Name
          <Input
            value={title}
            maxLength={120}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Keep the bank's name"
          />
        </label>
        <label className="flex flex-col gap-1.5 text-caption text-muted-foreground">
          Category
          <Select
            className="w-full"
            value={category}
            options={[
              { value: LEAVE, label: "Keep the usual category" },
              ...EDITABLE_CATEGORIES.map((c) => ({ value: c, label: c })),
            ]}
            onChange={setCategory}
          />
        </label>
        <p className="text-caption text-muted-foreground">
          Changes the {rule.payments} {rule.payments === 1 ? "payment" : "payments"} it labels now, and the next ones.
        </p>
        <div className="mt-2 flex flex-col gap-2 rounded-lg border border-border p-3">
          <label htmlFor="rule-keep" className="flex items-start gap-2.5 text-footnote text-foreground">
            <Checkbox id="rule-keep" checked={keep} onCheckedChange={setKeep} className="mt-0.5" />
            Keep its label on the payments it already named
          </label>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="self-start text-destructive"
            disabled={busy}
            onClick={() => void run(() => deleteLabelRule(rule.id, keep))}
          >
            Delete rule
          </Button>
          <p className="text-caption text-muted-foreground">
            {keep
              ? "They keep it for good: no rule changes them again, only you, one at a time."
              : "They go back to the bank’s name and the usual category."}
          </p>
        </div>
      </DialogBody>
      <Button type="submit" className="mt-5 pointer-fine:self-end" disabled={busy || empty}>
        {busy && <Loader2 className="animate-spin" />}
        Save
      </Button>
    </form>
  );
}
