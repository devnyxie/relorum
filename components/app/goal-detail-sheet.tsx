"use client";

import { AnimatedNumber } from "./animated-number";
import { useRef, useState } from "react";
import { Check, ChevronDown, Loader2, Trash2, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { AnimatePresence, motion } from "motion/react";
import { Badge } from "@/components/ui/badge";
import { DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { InputGroup, InputGroupInput } from "@/components/ui/input-group";
import { MoneyAddon } from "./money-addon";
import { useConfirm } from "@/lib/use-confirm";
import { SaveCancelled, saveWithFeedback } from "@/lib/save";
import { formatPrice, toISO } from "@/lib/domain";
import { goalPaceCaption } from "@/lib/goal-pace";
import { goalIconInputFromSelection } from "@/lib/goal-icon-selection";
import { IconSelection } from "@/lib/icon-selection";
import { GOAL_YEARS_AHEAD, type Goal, type GoalContribution, type GoalIconInput, type NeedsConfirmation, type ScheduleInput, type AccountAmount } from "@/lib/goals-api";
import { accountLabel, type Account } from "@/lib/accounts-api";
import { useAppState } from "@/lib/app-state";
import { useCurrencyOptions } from "@/lib/use-currency-options";
import { GoalIcon } from "./goal-icon";
import { GoalProgressBar } from "./goal-progress-bar";
import { IconPickerModal } from "./icon-picker-modal";
import { AutosaveSelect, AutosaveText } from "./autosave-field";
import { describeOverdrawn, freeFor, GoalHoldingsSection, goalSegments, type HoldingsInput } from "./goal-holdings";
import { Select } from "@/components/ui/select";
import { DetailSheet } from "./detail-sheet";
import { DetailIdentity, DetailHero, DetailTypeLabel } from "./detail-layout";
import { SettingsRow, SettingsSection } from "./settings/settings-list";
import { SheetToolbar, useScrolled } from "./sheet-toolbar";
import { DateField } from "@/components/app/date-field";
import { DayOfMonthField } from "@/components/app/day-of-month-field";
import { numericInput } from "@/lib/numeric-input";
import { cn } from "@/lib/utils";

type GoalEditPayload = { name: string; currency?: string; target?: number; targetDate?: string } & GoalIconInput;
type DepositInput = AccountAmount;

// Same sheet as items' detail (detail-sheet.tsx) - a floating side
// panel on desktop, a bottom sheet with a swipe handle on phone width,
// picked by the sheet itself. Driven by plain state (use-goals.ts's
// viewingGoalId) the same way LogEventModal/NewGoalSheet are.
// Always mounted, closed, from page load - a drawer that mounts at the moment
// it opens has no frame to transition from (reliably skipped on heavy pages
// like Expenses). Pass the last goal via useRetained so content survives the
// exit transition.
export function GoalDetailSheet({
  open,
  goal,
  onClose,
  onDeposit,
  onSetHoldings,
  onUpdate,
  onSetSchedule,
  onPauseSchedule,
  onComplete,
  onReopen,
  onDelete,
}: {
  open: boolean;
  goal: Goal | null;
  onClose: () => void;
  onDeposit: (id: string, input: DepositInput, force?: boolean) => Promise<Goal | NeedsConfirmation>;
  onSetHoldings: (id: string, holdings: HoldingsInput, force?: boolean) => Promise<Goal | NeedsConfirmation>;
  onUpdate: (id: string, input: GoalEditPayload) => Promise<void>;
  onSetSchedule: (id: string, input: ScheduleInput) => Promise<Goal>;
  onPauseSchedule: (id: string) => Promise<void>;
  onComplete: (id: string) => Promise<void>;
  onReopen: (id: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}) {
  return (
    <DetailSheet
      open={open && goal !== null}
      onOpenChange={(open) => !open && onClose()}
      title={goal?.name ?? "Goal"}
    >
      {goal && (
        <GoalDetailBody
          goal={goal}
          onClose={onClose}
          onDeposit={onDeposit}
          onSetHoldings={onSetHoldings}
          onUpdate={onUpdate}
          onSetSchedule={onSetSchedule}
          onPauseSchedule={onPauseSchedule}
          onComplete={onComplete}
          onReopen={onReopen}
          onDelete={onDelete}
        />
      )}
    </DetailSheet>
  );
}

// updateGoal is a full-replace PATCH (goals-api.ts), not per-field - every
// inline editor below reconstructs the goal's current full field set with
// just its own field(s) overridden, through this one helper, mirroring
// item-edit-payload.ts's buildEditPayload for the exact same reason.
function buildGoalEditPayload(
  goal: Goal,
  overrides: Partial<{
    name: string;
    target: number | undefined;
    targetDate: string | undefined;
    iconKey: string | undefined;
    customIconId: string | undefined;
  }>,
): GoalEditPayload {
  return {
    name: overrides.name ?? goal.name,
    iconKey: "iconKey" in overrides ? overrides.iconKey : goal.iconKey,
    customIconId: "customIconId" in overrides ? overrides.customIconId : goal.customIconId,
    target: "target" in overrides ? overrides.target : goal.target != null ? parseFloat(goal.target) : undefined,
    targetDate: "targetDate" in overrides ? overrides.targetDate : goal.targetDate,
  };
}

// The account a deposit starts on: one in the goal's currency with the most
// free, else the one last used, else the first.
function defaultAccount(goal: Goal, accounts: Account[]): Account | undefined {
  const usable = accounts.filter((a) => !a.excluded);
  const same = usable.filter((a) => a.currency === goal.currency).sort((a, b) => freeFor(b) - freeFor(a));
  const lastUsed = goal.contributions.at(-1)?.accountId;
  return same[0] ?? usable.find((a) => a.id === lastUsed) ?? usable[0];
}

// Today's rate from the goal's currency to the account's, through the
// primary one; null when either is unrated.
function goalToAccountRate(goal: Goal, account: Account): number | null {
  if (account.currency === goal.currency) return 1;
  return goal.primaryRate != null && account.primaryRate ? goal.primaryRate / account.primaryRate : null;
}

// The one-tap deposit this app is really for - a plain visible field
// instead of a second popover to open. The amount is in the goal's
// currency; what that is on the chosen account shows underneath, since
// that's what the account sets aside.
function DepositField({
  goal,
  accounts,
  busy,
  onDeposit,
}: {
  goal: Goal;
  accounts: Account[];
  busy: boolean;
  onDeposit: (input: DepositInput) => void;
}) {
  const [amount, setAmount] = useState("");
  const [accountId, setAccountId] = useState<string | null>(null);
  const account = accounts.find((a) => a.id === accountId) ?? defaultAccount(goal, accounts);
  const parsed = parseFloat(amount);
  const valid = account != null && !Number.isNaN(parsed) && parsed > 0;
  const suggested = goal.suggestedMonthlyPace ? parseFloat(goal.suggestedMonthlyPace) : null;
  const usable = accounts.filter((a) => !a.excluded);

  if (!account) {
    return (
      <p className="text-footnote text-muted-foreground">
        Money for a goal is set aside on one of your accounts. Connect a bank or add an account in Settings to start.
      </p>
    );
  }

  const rate = goalToAccountRate(goal, account);
  const onAccount = valid && rate != null ? parsed * rate : null;
  const free = freeFor(account);
  // Only worth saying once the deposit gets close to what the account has.
  const nearFree = onAccount != null && onAccount > free * 0.8;

  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (!valid) return;
        onDeposit({ accountId: account.id, goalAmount: parsed });
        setAmount("");
      }}
    >
      <div className="flex gap-2">
        <InputGroup className="h-11 min-w-0 flex-1 rounded-xl">
          <MoneyAddon currency={goal.currency} />
          <InputGroupInput
            aria-label="Deposit amount"
            value={amount}
            {...numericInput("decimal", setAmount)}
            placeholder="Amount"
          />
        </InputGroup>
        <Button type="submit" size="action" className="px-5" disabled={busy || !valid}>
          {busy && <Loader2 className="size-3.5 animate-spin" />}
          Deposit
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-caption text-muted-foreground">
        {onAccount != null && account.currency !== goal.currency && (
          <span className="tabular-nums">≈ {formatPrice(onAccount, account.currency)}</span>
        )}
        <span>from</span>
        {usable.length > 1 ? (
          <Select
            value={account.id}
            options={usable.map((a) => ({ value: a.id, label: `${accountLabel(a, accounts)} · ${a.currency}` }))}
            onChange={setAccountId}
            ariaLabel="Account to set money aside on"
            appearance="plain"
            className="text-caption"
          />
        ) : (
          <span className="text-foreground">
            {accountLabel(account, accounts)} · {account.currency}
          </span>
        )}
        {suggested != null && (
          <button
            type="button"
            onClick={() => setAmount(suggested.toFixed(2))}
            className="ml-auto rounded-full border border-border px-2.5 py-1 text-caption text-muted-foreground transition-colors hover:border-accent hover:text-accent"
          >
            Use suggested {formatPrice(suggested, goal.currency)}
          </button>
        )}
      </div>
      {nearFree && (
        <p className={cn("text-caption tabular-nums", onAccount! > free ? "text-(--expected-spend)" : "text-muted-foreground")}>
          {formatPrice(Math.max(0, free), account.currency)} available on this account
        </p>
      )}
    </form>
  );
}

function GoalDetailBody({
  goal,
  onClose,
  onDeposit,
  onSetHoldings,
  onUpdate,
  onSetSchedule,
  onPauseSchedule,
  onComplete,
  onReopen,
  onDelete,
}: {
  goal: Goal;
  onClose: () => void;
  onDeposit: (id: string, input: DepositInput, force?: boolean) => Promise<Goal | NeedsConfirmation>;
  onSetHoldings: (id: string, holdings: HoldingsInput, force?: boolean) => Promise<Goal | NeedsConfirmation>;
  onUpdate: (id: string, input: GoalEditPayload) => Promise<void>;
  onSetSchedule: (id: string, input: ScheduleInput) => Promise<Goal>;
  onPauseSchedule: (id: string) => Promise<void>;
  onComplete: (id: string) => Promise<void>;
  onReopen: (id: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}) {
  const { confirm, dialog: confirmDialog } = useConfirm();
  const { scrolled, onScroll } = useScrolled();
  const { accounts } = useAppState();
  const [editingHoldings, setEditingHoldings] = useState(false);
  const holdingsRef = useRef<HTMLDivElement>(null);
  const currencyOptions = useCurrencyOptions(goal.currency);
  const [depositBusy, setDepositBusy] = useState(false);
  const [iconPickerOpen, setIconPickerOpen] = useState(false);
  const { currency } = goal;
  const progress = parseFloat(goal.progress);
  const target = goal.target != null ? parseFloat(goal.target) : null;
  const caption = goalPaceCaption(goal, accounts);

  // This app can only read your bank, never move money - a deposit sets
  // money aside on an account. More than it has free is allowed (a bonus
  // that hasn't synced yet is a real reason to), but as a deliberate
  // choice - see server/goals/money.go's setAside.
  async function handleDeposit(input: DepositInput) {
    setDepositBusy(true);
    try {
      const result = await onDeposit(goal.id, input);
      if ("needsConfirmation" in result) {
        const proceed = await confirm({
          title: "Set aside more than is free?",
          description: describeOverdrawn(result, accounts),
          confirmLabel: "Deposit anyway",
        });
        if (proceed) await onDeposit(goal.id, input, true);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't add the deposit");
    } finally {
      setDepositBusy(false);
    }
  }

  // With one account behind it, the total is unambiguous: a new one is what
  // that account holds, converted from the goal's currency at today's rate.
  async function setTotal(total: number) {
    const holdings = [{ accountId: goal.holdings[0].accountId, goalAmount: total }];
    const result = await onSetHoldings(goal.id, holdings);
    if (!("needsConfirmation" in result)) return;
    const proceed = await confirm({
      title: "Set aside more than is free?",
      description: describeOverdrawn(result, accounts),
      confirmLabel: "Save anyway",
    });
    if (!proceed) throw new SaveCancelled();
    await onSetHoldings(goal.id, holdings, true);
  }

  // Several accounts: which one changes is the user's call, in the editor.
  function editHoldings() {
    setEditingHoldings(true);
    requestAnimationFrame(() => holdingsRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }));
  }

  function handleIconSelect(selection: IconSelection) {
    saveWithFeedback(() => onUpdate(goal.id, buildGoalEditPayload(goal, goalIconInputFromSelection(selection))));
    setIconPickerOpen(false);
  }

  async function handleDelete() {
    const ok = await confirm({
      title: `Delete ${goal.name}?`,
      description: "Its deposit history is deleted too. This can't be undone.",
      confirmLabel: "Delete",
      destructive: true,
    });
    if (ok) {
      onClose();
      onDelete(goal.id);
    }
  }

  const scheduleOn = goal.schedule?.active === true;
  const scheduleAccount =
    accounts.find((a) => a.id === goal.schedule?.accountId) ?? defaultAccount(goal, accounts);
  const scheduleCurrency = scheduleAccount?.currency ?? currency;

  function saveSchedule(overrides: Partial<ScheduleInput>): Promise<Goal> {
    const mode = overrides.mode ?? goal.schedule!.mode;
    return onSetSchedule(goal.id, {
      accountId: overrides.accountId ?? scheduleAccount!.id,
      mode,
      amount: mode === "fixed" ? (overrides.amount ?? parseFloat(goal.schedule?.amount ?? "1")) : undefined,
      dayOfMonth: overrides.dayOfMonth ?? goal.schedule?.dayOfMonth ?? 1,
      active: true,
    });
  }

  // Automatic auto-save works its amount out from the target and date, so
  // losing either settles it server-side (settleAutoSchedule): fixed at what
  // it was about to save, or off. Said before it happens.
  async function confirmLeavingAuto(losing: "amount" | "date"): Promise<boolean> {
    if (!scheduleOn || goal.schedule!.mode !== "auto") return true;
    const needs = losing === "date" ? "your target date" : "your target amount and date";
    const amount = goal.schedule!.amount;
    return confirm({
      title: losing === "date" ? "Remove the target date?" : "Remove the target?",
      description: amount
        ? `Automatic auto-save works out each month's amount from ${needs}. Without it, auto-save keeps going at ${formatPrice(parseFloat(amount), scheduleCurrency)} a month as a fixed amount, which you can change any time.`
        : `Automatic auto-save works out each month's amount from ${needs}. Without it, auto-save turns off.`,
      confirmLabel: losing === "date" ? "Remove date" : "Remove target",
    });
  }

  async function saveTarget(value: string) {
    const newTarget = value === "" ? undefined : Number(value);
    if (newTarget == null && !(await confirmLeavingAuto("amount"))) throw new SaveCancelled();
    // A date needs a target - clearing the amount clears the date too.
    await onUpdate(goal.id, buildGoalEditPayload(goal, { target: newTarget, targetDate: newTarget != null ? goal.targetDate : undefined }));
  }

  async function saveTargetDate(targetDate: string) {
    if (targetDate === "" && !(await confirmLeavingAuto("date"))) throw new SaveCancelled();
    await onUpdate(goal.id, buildGoalEditPayload(goal, { targetDate: targetDate || undefined }));
  }

  function setScheduleMode(value: string): Promise<unknown> {
    if (value === "off") return onPauseSchedule(goal.id);
    if (value === "auto") return saveSchedule({ mode: "auto" });
    // A fresh fixed amount starts at the suggested pace when the account is in the goal's currency.
    const amount =
      goal.schedule?.mode === "fixed" ? goal.schedule.amount : scheduleCurrency === currency ? goal.suggestedMonthlyPace : undefined;
    return saveSchedule({ mode: "fixed", amount: amount ? parseFloat(amount) : 1 });
  }

  // The shared detail layout (detail-layout.tsx): what you have, adding
  // money, the settings you rarely touch, then history.
  return (
    <div className="flex min-w-0 flex-1 flex-col overflow-y-auto" onScroll={onScroll}>
      {confirmDialog}
      <SheetToolbar
        scrolled={scrolled}
        onClose={onClose}
        leading={null}
        menu={
          <>
            {!goal.completed && (
              <DropdownMenuItem onClick={() => onComplete(goal.id)}>
                <Check />
                Mark as done
              </DropdownMenuItem>
            )}
            {goal.completed && (
              <DropdownMenuItem onClick={() => onReopen(goal.id)}>
                <Undo2 />
                Reopen
              </DropdownMenuItem>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onClick={handleDelete}>
              <Trash2 />
              Delete goal
            </DropdownMenuItem>
          </>
        }
      />
      <div className="mx-auto flex w-full max-w-xl flex-col gap-7 px-5 pb-8 pt-2 md:px-8">
        <DetailIdentity
          icon={
            <button
              type="button"
              onClick={() => setIconPickerOpen(true)}
              aria-label="Choose icon"
              className="block rounded-xl transition-transform active:scale-95"
            >
              <GoalIcon
                iconKey={goal.iconKey}
                customIconId={goal.customIconId}
                size="lg"
                className={goal.completed ? "opacity-50" : undefined}
              />
            </button>
          }
          name={
            <AutosaveText
              value={goal.name}
              onSave={(name) => onUpdate(goal.id, buildGoalEditPayload(goal, { name }))}
              ariaLabel="Goal name"
              className="truncate text-title2 font-semibold tracking-tight text-foreground"
              appearance="plain"
            />
          }
          meta={
            <>
              <DetailTypeLabel label="Savings goal" color="var(--goals)" />
              {goal.completed && <Badge variant="secondary">Done</Badge>}
            </>
          }
        />

        <DetailHero
          value={
            goal.holdings.length === 1 ? (
              <AutosaveText
                value={goal.progress}
                format={(value) => <AnimatedNumber value={parseFloat(value)} currency={currency} delay={0.15} />}
                numeric="decimal"
                parse={(raw) => {
                  const parsed = Number(raw.trim());
                  return raw.trim() === "" || Number.isNaN(parsed) || parsed < 0 ? null : raw.trim();
                }}
                onSave={(value) => setTotal(Number(value))}
                ariaLabel="Saved so far"
                appearance="plain"
              />
            ) : goal.holdings.length > 1 ? (
              <button type="button" onClick={editHoldings} aria-label="Edit where it's saved" className="text-left">
                <AnimatedNumber value={progress} currency={currency} delay={0.15} />
              </button>
            ) : (
              <AnimatedNumber value={progress} currency={currency} delay={0.15} />
            )
          }
          unit={target != null ? `of ${formatPrice(target, currency)}` : undefined}
          visual={
            target != null &&
            !goal.completed && (
              <GoalProgressBar
                progress={progress}
                target={target}
                segments={goalSegments(goal, accounts)}
                className="h-2"
              />
            )
          }
          caption={caption}
        />

        {!goal.completed && <DepositField goal={goal} accounts={accounts} busy={depositBusy} onDeposit={handleDeposit} />}

        {goal.holdings.length > 0 && (
          <div ref={holdingsRef}>
            <GoalHoldingsSection
              goal={goal}
              accounts={accounts}
              editing={editingHoldings}
              onEditingChange={setEditingHoldings}
              onSave={(holdings, force) => onSetHoldings(goal.id, holdings, force)}
            />
          </div>
        )}

        {!goal.completed && scheduleAccount && (
          <SettingsSection
            title="Auto-save"
            footer={
              scheduleOn &&
              (goal.schedule!.mode === "auto"
                ? "Adjusts by itself as you save or the date gets closer. Changes apply from the next auto-save date."
                : "Changes apply from the next auto-save date.")
            }
          >
            <SettingsRow label="Mode">
              <AutosaveSelect
                value={scheduleOn ? goal.schedule!.mode : "off"}
                options={[
                  { value: "off", label: "Off" },
                  { value: "fixed", label: "Fixed" },
                  ...((target != null && goal.targetDate) || (scheduleOn && goal.schedule!.mode === "auto") ? [{ value: "auto", label: "Automatic" }] : []),
                ]}
                onSave={setScheduleMode}
                ariaLabel="Auto-save"
                className="w-44"
              />
            </SettingsRow>
            {scheduleOn && accounts.filter((a) => !a.excluded).length > 1 && (
              <SettingsRow label="From">
                <AutosaveSelect
                  value={scheduleAccount.id}
                  options={accounts
                    .filter((a) => !a.excluded)
                    .map((a) => ({ value: a.id, label: `${accountLabel(a, accounts)} · ${a.currency}` }))}
                  onSave={(accountId) => saveSchedule({ accountId })}
                  ariaLabel="Auto-save account"
                  className="w-44"
                />
              </SettingsRow>
            )}
            {scheduleOn && goal.schedule!.mode === "fixed" && (
              <SettingsRow label="Amount">
                <AutosaveText
                  value={goal.schedule!.amount ?? ""}
                  format={(amount) => formatPrice(parseFloat(amount), scheduleCurrency)}
                  numeric="decimal"
                  parse={(raw) => {
                    const trimmed = raw.trim();
                    const parsed = Number(trimmed);
                    return trimmed === "" || Number.isNaN(parsed) || parsed <= 0 ? null : trimmed;
                  }}
                  onSave={(amount) => saveSchedule({ mode: "fixed", amount: parseFloat(amount) })}
                  ariaLabel="Auto-save amount"
                  className="tabular-nums"
                />
              </SettingsRow>
            )}
            {scheduleOn && goal.schedule!.mode === "auto" && (
              <SettingsRow label="Amount">
                <span className="text-footnote tabular-nums text-foreground">
                  {goal.schedule!.amount ? formatPrice(parseFloat(goal.schedule!.amount), scheduleCurrency) : "Nothing needed"}
                </span>
              </SettingsRow>
            )}
            {scheduleOn && (
              <SettingsRow label="Day">
                <DayOfMonthField
                  value={goal.schedule!.dayOfMonth}
                  onChange={(day) => saveWithFeedback(() => saveSchedule({ dayOfMonth: day }))}
                  ariaLabel="Auto-save day"
                  className="w-44"
                />
              </SettingsRow>
            )}
          </SettingsSection>
        )}

        <SettingsSection title="Target">
          <SettingsRow label="Currency" description="Changing it converts the target at today's rate.">
            <Select searchable
              options={currencyOptions}
              value={currency}
              onChange={(next) =>
                next !== currency && saveWithFeedback(() => onUpdate(goal.id, { ...buildGoalEditPayload(goal, {}), currency: next }))
              }
              searchPlaceholder="Search currencies"
              className="sm:w-56"
            />
          </SettingsRow>
          <SettingsRow label="Amount">
            <AutosaveText
              value={goal.target ?? ""}
              format={(value) => formatPrice(parseFloat(value), currency)}
              numeric="decimal"
              emptyLabel="No target"
              parse={(raw) => {
                const trimmed = raw.trim();
                if (trimmed === "") return "";
                const parsed = Number(trimmed);
                return Number.isNaN(parsed) || parsed < 0 ? null : trimmed;
              }}
              onSave={saveTarget}
              ariaLabel="Target amount"
              className="tabular-nums"
            />
          </SettingsRow>
          <SettingsRow label="Target date">
            <DateField
              value={goal.targetDate ?? ""}
              min={toISO(new Date())}
              yearsAhead={GOAL_YEARS_AHEAD}
              placeholder={target != null ? "No date" : "Add an amount first"}
              disabled={target == null}
              clearable
              onChange={(targetDate) => saveWithFeedback(() => saveTargetDate(targetDate))}
              ariaLabel="Target date"
              className="w-44"
            />
          </SettingsRow>
        </SettingsSection>

        {goal.contributions.length > 0 && <GoalHistory contributions={goal.contributions} accounts={accounts} />}
      </div>
      <IconPickerModal
        name={goal.name}
        open={iconPickerOpen}
        onClose={() => setIconPickerOpen(false)}
        onSelect={handleIconSelect}
        currentIconKey={goal.iconKey}
        currentCustomIconId={goal.customIconId}
      />
    </div>
  );
}


type HistoryMonth = {
  key: string;
  label: string;
  entries: GoalContribution[];
  // Net per currency: a month can hold money from accounts in several.
  totals: Map<string, number>;
  corrections: Map<string, number>;
};

function add(map: Map<string, number>, currency: string, amount: number) {
  map.set(currency, (map.get(currency) ?? 0) + amount);
}

// Deposits grouped by month, newest first. Corrections (edited amounts) are
// bookkeeping, not money anyone saved, so each month folds them into one net
// line per currency instead of listing every edit.
function groupHistory(contributions: GoalContribution[], currencyOf: (accountId: string) => string): HistoryMonth[] {
  const byMonth = new Map<string, HistoryMonth>();
  for (const c of contributions) {
    const key = c.occurredAt.slice(0, 7);
    let month = byMonth.get(key);
    if (!month) {
      const [y, m] = key.split("-").map(Number);
      month = {
        key,
        label: new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: "long", year: "numeric" }),
        entries: [],
        totals: new Map(),
        corrections: new Map(),
      };
      byMonth.set(key, month);
    }
    const amount = parseFloat(c.amount);
    const currency = currencyOf(c.accountId);
    add(month.totals, currency, amount);
    if (c.source === "adjustment") add(month.corrections, currency, amount);
    else month.entries.push(c);
  }
  const months = [...byMonth.values()].sort((a, b) => b.key.localeCompare(a.key));
  for (const m of months) m.entries.sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));
  return months;
}

function shortDate(occurredAt: string): string {
  const [y, m, d] = occurredAt.slice(0, 10).split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function signed(amount: number, currency: string): string {
  return `${amount < 0 ? "−" : "+"}${formatPrice(Math.abs(amount), currency)}`;
}

function GoalHistory({ contributions, accounts }: { contributions: GoalContribution[]; accounts: Account[] }) {
  const byId = new Map(accounts.map((a) => [a.id, a]));
  const currencyOf = (accountId: string) => byId.get(accountId)?.currency ?? "";
  const months = groupHistory(contributions, currencyOf);
  const showAccounts = new Set(contributions.map((c) => c.accountId)).size > 1;
  const [open, setOpen] = useState<Set<string>>(() => new Set(months.slice(0, 1).map((m) => m.key)));

  function toggle(key: string) {
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  return (
    <SettingsSection title="History">
        {months.map((m) => {
          const expanded = open.has(m.key);
          const [only] = m.totals.size === 1 ? [...m.totals] : [];
          return (
            // A month row is its own tap target, so it sets its own height.
            <div key={m.key} className="py-0!">
              <button
                type="button"
                onClick={() => toggle(m.key)}
                aria-expanded={expanded}
                className="flex min-h-12 w-full items-center justify-between gap-4 py-2.5 text-left text-footnote"
              >
                <span className="text-foreground">{m.label}</span>
                <span className="flex items-center gap-2 tabular-nums text-muted-foreground">
                  {only && signed(only[1], only[0])}
                  <ChevronDown className={`size-4 text-faint transition-transform ${expanded ? "rotate-180" : ""}`} />
                </span>
              </button>
              <AnimatePresence initial={false}>
              {expanded && (
                <motion.ul
                  className="flex flex-col gap-2 overflow-hidden pb-3 text-footnote tabular-nums"
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: "auto", opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
                >
                  {m.entries.map((c) => {
                    const account = byId.get(c.accountId);
                    return (
                      <li key={c.id} className="flex justify-between gap-3">
                        <span className="min-w-0 truncate text-muted-foreground">
                          {shortDate(c.occurredAt)} · {c.source === "scheduled" ? "Auto-saved" : "Deposit"}
                          {showAccounts && account && ` · ${accountLabel(account, accounts)}`}
                        </span>
                        <span className="shrink-0 text-foreground">{signed(parseFloat(c.amount), currencyOf(c.accountId))}</span>
                      </li>
                    );
                  })}
                  {[...m.corrections].filter(([, v]) => Math.abs(v) >= 0.005).map(([cur, v]) => (
                    <li key={cur} className="flex justify-between gap-3">
                      <span className="text-muted-foreground">Corrections</span>
                      <span className={v < 0 ? "text-destructive" : "text-foreground"}>{signed(v, cur)}</span>
                    </li>
                  ))}
                </motion.ul>
              )}
              </AnimatePresence>
            </div>
          );
        })}
    </SettingsSection>
  );
}
