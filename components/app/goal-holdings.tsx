"use client";

import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useState } from "react";
import { Loader2, Plus } from "lucide-react";
import { toast } from "sonner";
import { accountColor, accountLabel, type Account } from "@/lib/accounts-api";
import { formatPrice } from "@/lib/domain";
import type { AccountAmount, Goal, NeedsConfirmation } from "@/lib/goals-api";
import { numericInput } from "@/lib/numeric-input";
import { useConfirm } from "@/lib/use-confirm";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupInput } from "@/components/ui/input-group";
import type { BarSegment } from "./goal-progress-bar";
import { MoneyAddon } from "./money-addon";
import { SettingsSection } from "./settings/settings-list";

export type HoldingsInput = AccountAmount[];

// What an account has free for a goal: its balance less what every open
// goal sets aside there, plus what this goal already holds on it.
export function freeFor(account: Account, holding = 0): number {
  return parseFloat(account.balance ?? "0") - parseFloat(account.setAside) + holding;
}

// The goal's money per account as bar segments, in the goal's currency and
// each account's own color, in Banks & accounts order.
export function goalSegments(goal: Goal, accounts: Account[]): BarSegment[] {
  const order = (id: string) => {
    const i = accounts.findIndex((a) => a.id === id);
    return i < 0 ? accounts.length : i;
  };
  return [...goal.holdings]
    .sort((a, b) => order(a.accountId) - order(b.accountId))
    .map((h) => ({ amount: parseFloat(h.inGoalCurrency ?? "0"), color: accountColor(h.accountId, accounts) }));
}

export function describeOverdrawn(result: NeedsConfirmation, accounts: Account[]): string {
  const parts = result.accounts.map((o) => {
    const account = accounts.find((a) => a.id === o.accountId);
    return `${account ? accountLabel(account, accounts) : "That account"} has ${formatPrice(parseFloat(o.free), o.currency)} free`;
  });
  return `${parts.join(", ")}. Setting aside more is fine when money's on its way, but no money moves either way.`;
}

// Where a goal's money is set aside: one row per account, in the account's
// own currency, with its share of the goal. Edit turns the rows into
// amounts to type; saving records only what changed, per account.
// editing is the caller's, so tapping the goal's total can open it.
export function GoalHoldingsSection({
  goal,
  accounts,
  editing,
  onEditingChange,
  onSave,
}: {
  goal: Goal;
  accounts: Account[];
  editing: boolean;
  onEditingChange: (editing: boolean) => void;
  onSave: (holdings: HoldingsInput, force?: boolean) => Promise<Goal | NeedsConfirmation>;
}) {
  const setEditing = onEditingChange;
  const progress = parseFloat(goal.progress);
  const byId = new Map(accounts.map((a) => [a.id, a]));

  if (editing) {
    return <EditHoldings goal={goal} accounts={accounts} onSave={onSave} onDone={() => setEditing(false)} />;
  }

  return (
    <SettingsSection
      title="Saved on"
      action={
        accounts.length > 0 && (
          <Button variant="ghost" size="sm" onClick={() => setEditing(true)}>
            Edit
          </Button>
        )
      }
    >
      {goal.holdings.map((h) => {
        const account = byId.get(h.accountId);
        const currency = account?.currency ?? goal.currency;
        const inGoal = h.inGoalCurrency != null ? parseFloat(h.inGoalCurrency) : null;
        const share = inGoal != null && progress > 0 ? Math.round((inGoal / progress) * 100) : null;
        return (
          <div key={h.accountId} className="flex items-center justify-between gap-4 text-footnote">
            <span className="flex min-w-0 items-center gap-2.5">
              <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: accountColor(h.accountId, accounts) }} aria-hidden />
              <span className="truncate text-foreground">{account ? accountLabel(account, accounts) : "Disconnected account"}</span>
            </span>
            <span className="flex shrink-0 items-baseline gap-2 tabular-nums">
              {currency !== goal.currency && inGoal != null && (
                <span className="text-caption text-faint">≈ {formatPrice(inGoal, goal.currency)}</span>
              )}
              <span className="text-foreground">{formatPrice(parseFloat(h.amount), currency)}</span>
              {share != null && goal.holdings.length > 1 && <span className="w-9 text-right text-muted-foreground">{share}%</span>}
            </span>
          </div>
        );
      })}
    </SettingsSection>
  );
}

type Row = { accountId: string; held: number; draft: string };

function EditHoldings({
  goal,
  accounts,
  onSave,
  onDone,
}: {
  goal: Goal;
  accounts: Account[];
  onSave: (holdings: HoldingsInput, force?: boolean) => Promise<Goal | NeedsConfirmation>;
  onDone: () => void;
}) {
  const { confirm, dialog } = useConfirm();
  const [rows, setRows] = useState<Row[]>(() =>
    goal.holdings.map((h) => ({ accountId: h.accountId, held: parseFloat(h.amount), draft: String(parseFloat(h.amount)) })),
  );
  const [saving, setSaving] = useState(false);
  const byId = new Map(accounts.map((a) => [a.id, a]));
  const addable = accounts.filter((a) => !a.excluded && !rows.some((r) => r.accountId === a.id));

  const parsed = rows.map((r) => ({ ...r, amount: r.draft.trim() === "" ? 0 : Number(r.draft) }));
  const valid = parsed.every((r) => Number.isFinite(r.amount) && r.amount >= 0);
  const changes = parsed.filter((r) => Math.abs(r.amount - r.held) >= 0.005);

  function setDraft(accountId: string, draft: string) {
    setRows((prev) => prev.map((r) => (r.accountId === accountId ? { ...r, draft } : r)));
  }

  async function save() {
    if (!valid || changes.length === 0) return onDone();
    const holdings = changes.map((r) => ({ accountId: r.accountId, amount: r.amount }));
    setSaving(true);
    try {
      let result = await onSave(holdings);
      if ("needsConfirmation" in result) {
        const proceed = await confirm({
          title: "Set aside more than is free?",
          description: describeOverdrawn(result, accounts),
          confirmLabel: "Save anyway",
        });
        if (!proceed) return;
        result = await onSave(holdings, true);
      }
      onDone();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't save");
    } finally {
      setSaving(false);
    }
  }

  return (
    <SettingsSection title="Saved on" description="Amounts are in each account's own currency.">
      {dialog}
      {parsed.map((r) => {
        const account = byId.get(r.accountId);
        const currency = account?.currency ?? goal.currency;
        const free = account ? freeFor(account, r.held) : null;
        const delta = r.amount - r.held;
        return (
          <div key={r.accountId} className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
            <div className="flex min-w-0 flex-col">
              <span className="truncate text-footnote text-foreground">{account ? accountLabel(account, accounts) : "Disconnected account"}</span>
              {free != null && (
                <span className={free < r.amount ? "text-caption text-(--expected-spend)" : "text-caption text-muted-foreground"}>
                  {formatPrice(Math.max(0, free), currency)} available
                </span>
              )}
            </div>
            <div className="flex items-center gap-3">
              {Math.abs(delta) >= 0.005 && Number.isFinite(delta) && (
                <span className="text-caption tabular-nums text-muted-foreground">
                  {delta > 0 ? "+" : "−"}
                  {formatPrice(Math.abs(delta), currency)}
                </span>
              )}
              <InputGroup className="w-40">
                <MoneyAddon currency={currency} />
                <InputGroupInput
                  aria-label={`Amount on ${account ? accountLabel(account, accounts) : "account"}`}
                  value={r.draft}
                  placeholder="0"
                  {...numericInput("decimal", (v) => setDraft(r.accountId, v))}
                />
              </InputGroup>
            </div>
          </div>
        );
      })}
      {addable.length > 0 && (
        <DropdownMenu>
          <DropdownMenuTrigger className="flex w-fit items-center gap-2 rounded-md text-footnote font-medium text-accent outline-none focus-visible:ring-2 focus-visible:ring-ring/50">
            <Plus className="size-4" aria-hidden />
            Add from another account
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            {addable.map((a) => (
              <DropdownMenuItem key={a.id} onClick={() => setRows((prev) => [...prev, { accountId: a.id, held: 0, draft: "" }])}>
                {accountLabel(a, accounts)} · {a.currency}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      <div className="flex justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={onDone} disabled={saving}>
          Cancel
        </Button>
        <Button size="sm" onClick={save} disabled={saving || !valid}>
          {saving && <Loader2 className="animate-spin" />}
          Save
        </Button>
      </div>
    </SettingsSection>
  );
}
