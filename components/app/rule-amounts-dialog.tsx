"use client";

import { useState } from "react";
import { X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogClose, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Switch } from "@/components/ui/switch";
import type { ItemRule } from "@/lib/domain";
import type { RuleEdit } from "@/lib/items-api";
import { ruleBounds } from "@/lib/payee-text";

type Mode = "exact" | "range";

const parse = (raw: string) => {
  const n = Number(raw.trim().replace(",", "."));
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null;
};

// Which of a payee's payments count for the item: exactly one amount, or
// any between two. Set here, the amounts are exact - no learned slack.
export function RuleAmountsDialog({
  rule,
  itemName,
  open,
  onClose,
  onSave,
}: {
  rule: ItemRule;
  itemName: string;
  open: boolean;
  onClose: () => void;
  onSave: (edit: RuleEdit) => Promise<void>;
}) {
  // Mounted per edit, so the rule's current amounts are the starting point.
  const [bounds] = useState(() => ruleBounds(rule));
  const [mode, setMode] = useState<Mode>(bounds && bounds.hi - bounds.lo >= 0.01 ? "range" : "exact");
  const [from, setFrom] = useState(bounds ? bounds.lo.toFixed(2) : "");
  const [to, setTo] = useState(bounds ? bounds.hi.toFixed(2) : "");
  const [askOutside, setAskOutside] = useState(rule.askOutside);
  const [saving, setSaving] = useState(false);

  const lo = parse(from);
  const hi = mode === "exact" ? lo : parse(to);
  const valid = lo != null && hi != null && lo <= hi;
  const currency = rule.currency ? ` ${rule.currency}` : "";

  async function save() {
    if (!valid) return;
    setSaving(true);
    try {
      await onSave({ amountMin: lo, amountMax: hi, askOutside });
      toast.success("Saved. Matching payments link now");
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't save");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle>Payments from {rule.payee}</DialogTitle>
          <DialogClose>
            <X />
          </DialogClose>
        </DialogHeader>
        <DialogBody>
          <p className="text-footnote text-muted-foreground">
            Which of {rule.payee}&apos;s payments are {itemName}? New ones that match link on their own.
          </p>
          <SegmentedControl
            value={mode}
            onChange={setMode}
            ariaLabel="Amount"
            options={[
              { value: "exact", label: "Exactly" },
              { value: "range", label: "Between" },
            ]}
          />
          <div className="flex items-center gap-2">
            <Input
              inputMode="decimal"
              aria-label={mode === "exact" ? "Amount" : "From"}
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              className="tabular-nums"
            />
            {mode === "range" && (
              <>
                <span className="text-footnote text-muted-foreground">and</span>
                <Input inputMode="decimal" aria-label="To" value={to} onChange={(e) => setTo(e.target.value)} className="tabular-nums" />
              </>
            )}
            {currency && <span className="text-footnote text-muted-foreground">{currency.trim()}</span>}
          </div>
          {from !== "" && !valid && (
            <p className="text-footnote text-destructive">{mode === "range" ? "Enter two amounts, the smaller first." : "Enter an amount."}</p>
          )}
          <label className="flex items-start justify-between gap-4">
            <span className="flex flex-col">
              <span className="text-callout text-foreground">Ask about other amounts</span>
              <span className="text-footnote text-muted-foreground">
                A payment from {rule.payee} close to these asks whether it&apos;s {itemName} too.
              </span>
            </span>
            <Switch checked={askOutside} onCheckedChange={setAskOutside} />
          </label>
          <Button size="lg" disabled={!valid || saving} onClick={save} className="mt-2">
            Save
          </Button>
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
