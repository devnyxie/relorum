"use client";

import { AnimatedNumber } from "./animated-number";
import { Input } from "@/components/ui/input";
import { EditorActions } from "./editor-actions";
import { useState } from "react";
import { Banknote, CalendarClock, CalendarDays, Check, ChevronDown, Loader2, Repeat, Target, Trash2, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { AnimatePresence, motion } from "motion/react";
import { Badge } from "@/components/ui/badge";
import { DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { InputGroup, InputGroupInput } from "@/components/ui/input-group";
import { MoneyAddon } from "./money-addon";
import { PropertyRow } from "@/components/ui/property-row";
import { useConfirm } from "@/lib/use-confirm";
import { formatPrice, toISO } from "@/lib/domain";
import { DAY_OPTIONS, goalPaceCaption, ordinal } from "@/lib/goal-pace";
import { goalIconInputFromSelection } from "@/lib/goal-icon-selection";
import { IconSelection } from "@/lib/icon-selection";
import { GOAL_YEARS_AHEAD, type Goal, type GoalContribution, type GoalIconInput, type NeedsConfirmation } from "@/lib/goals-api";
import { GoalIcon } from "./goal-icon";
import { GoalProgressBar } from "./goal-progress-bar";
import { IconPickerModal } from "./icon-picker-modal";
import { InlineEditableSelect, InlineEditableText } from "./inline-editable";
import { RowEditButton } from "./item-detail-shared";
import { ItemDetailSheet } from "./item-detail-sheet";
import { SettingsGroup, SettingsNote } from "./settings-group";
import { SheetToolbar, useScrolled } from "./sheet-toolbar";
import { DateField } from "@/components/app/date-field";

type GoalEditPayload = { name: string; target?: number; targetDate?: string } & GoalIconInput;
type SetScheduleInput = { mode: "fixed" | "auto"; amount?: number; dayOfMonth: number; active: boolean };

// Same sheet as items' detail (item-detail-sheet.tsx) - a floating side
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
  currency,
  onClose,
  onDeposit,
  onAdjustProgress,
  onUpdate,
  onSetSchedule,
  onPauseSchedule,
  onComplete,
  onReopen,
  onDelete,
}: {
  open: boolean;
  goal: Goal | null;
  currency: string;
  onClose: () => void;
  onDeposit: (id: string, amount: number, force?: boolean) => Promise<Goal | NeedsConfirmation>;
  onAdjustProgress: (id: string, progress: number, force?: boolean) => Promise<Goal | NeedsConfirmation>;
  onUpdate: (id: string, input: GoalEditPayload) => Promise<void>;
  onSetSchedule: (id: string, input: SetScheduleInput) => Promise<Goal>;
  onPauseSchedule: (id: string) => Promise<void>;
  onComplete: (id: string) => Promise<void>;
  onReopen: (id: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}) {
  return (
    <ItemDetailSheet
      open={open && goal !== null}
      onOpenChange={(open) => !open && onClose()}
      title={goal?.name ?? "Goal"}
    >
      {goal && (
        <GoalDetailBody
          goal={goal}
          currency={currency}
          onClose={onClose}
          onDeposit={onDeposit}
          onAdjustProgress={onAdjustProgress}
          onUpdate={onUpdate}
          onSetSchedule={onSetSchedule}
          onPauseSchedule={onPauseSchedule}
          onComplete={onComplete}
          onReopen={onReopen}
          onDelete={onDelete}
        />
      )}
    </ItemDetailSheet>
  );
}

// updateGoal is a full-replace PATCH (goals-api.ts), not per-field - every
// inline editor below reconstructs the goal's current full field set with
// just its own field(s) overridden, through this one helper, mirroring
// item-detail-shared.tsx's own buildEditPayload for the exact same reason.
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

// The one-tap deposit this app is really for - a plain visible field
// instead of a second popover to open, with the suggested pace as a quick
// fill since that's the number most people will actually type.
function DepositField({
  currency,
  suggested,
  busy,
  onDeposit,
}: {
  currency: string;
  suggested: number | null;
  busy: boolean;
  onDeposit: (amount: number) => void;
}) {
  const [amount, setAmount] = useState("");
  const parsed = parseFloat(amount);
  const valid = !Number.isNaN(parsed) && parsed > 0;

  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (!valid) return;
        onDeposit(parsed);
        setAmount("");
      }}
    >
      <div className="flex gap-2">
        <InputGroup className="min-w-0 flex-1">
          <MoneyAddon currency={currency} />
          <InputGroupInput
            type="number"
            inputMode="decimal"
            min={0}
            step="0.01"
            aria-label="Deposit amount"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="Amount"
          />
        </InputGroup>
        <Button type="submit" size="lg" disabled={busy || !valid} className="h-11 px-5">
          {busy && <Loader2 className="size-3.5 animate-spin" />}
          Deposit
        </Button>
      </div>
      {suggested != null && (
        <button
          type="button"
          onClick={() => setAmount(suggested.toFixed(2))}
          className="self-start rounded-full border border-border px-2.5 py-1 text-caption text-muted-foreground transition-colors hover:border-accent hover:text-accent"
        >
          Use suggested {formatPrice(suggested, currency)}
        </button>
      )}
    </form>
  );
}

// Directly corrects the total, the way item-detail-shared.tsx's
// ItemStockRangeEditor directly corrects a stock count - a data-integrity
// fix, distinct from DepositField's "add a real deposit" above it.
function GoalProgressEditor({
  goal,
  busy,
  onSave,
  onCancel,
}: {
  goal: Goal;
  busy: boolean;
  onSave: (value: number) => void;
  onCancel: () => void;
}) {
  const [value, setValue] = useState(goal.progress);
  const parsed = parseFloat(value);
  const valid = !Number.isNaN(parsed) && parsed >= 0;

  return (
    <div className="flex w-full flex-col gap-1.5 rounded-md bg-raised p-2">
      <Input
        autoFocus
        type="number"
        min={0}
        step="0.01"
        inputMode="decimal"
        aria-label="Saved so far"
        value={value}
        onChange={(e) => setValue(e.target.value)}
      />
      <EditorActions saveDisabled={!valid} busy={busy} onSave={() => onSave(parsed)} onCancel={onCancel} />
    </div>
  );
}

function GoalDetailBody({
  goal,
  currency,
  onClose,
  onDeposit,
  onAdjustProgress,
  onUpdate,
  onSetSchedule,
  onPauseSchedule,
  onComplete,
  onReopen,
  onDelete,
}: {
  goal: Goal;
  currency: string;
  onClose: () => void;
  onDeposit: (id: string, amount: number, force?: boolean) => Promise<Goal | NeedsConfirmation>;
  onAdjustProgress: (id: string, progress: number, force?: boolean) => Promise<Goal | NeedsConfirmation>;
  onUpdate: (id: string, input: GoalEditPayload) => Promise<void>;
  onSetSchedule: (id: string, input: SetScheduleInput) => Promise<Goal>;
  onPauseSchedule: (id: string) => Promise<void>;
  onComplete: (id: string) => Promise<void>;
  onReopen: (id: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}) {
  const { confirm, dialog: confirmDialog } = useConfirm();
  const { scrolled, onScroll } = useScrolled();
  const [depositBusy, setDepositBusy] = useState(false);
  const [progressBusy, setProgressBusy] = useState(false);
  const [editingProgress, setEditingProgress] = useState(false);
  const [iconPickerOpen, setIconPickerOpen] = useState(false);
  const progress = parseFloat(goal.progress);
  const target = goal.target != null ? parseFloat(goal.target) : null;
  const caption = goalPaceCaption(goal, currency);

  // This app can only read your bank, never move money - a deposit is a
  // reservation against your real, unchanged balance. Reserving more than
  // that balance is allowed (a bonus that hasn't synced yet is a real
  // reason to), but it has to be a deliberate choice - see
  // server/goals/goals.go's ContributeGoal.
  async function handleDeposit(amount: number) {
    setDepositBusy(true);
    try {
      const result = await onDeposit(goal.id, amount);
      if ("needsConfirmation" in result) {
        const proceed = await confirm({
          title: "Reserve more than your balance?",
          description: `Your goals would hold ${formatPrice(parseFloat(result.resultingReserve), currency)} against a ${formatPrice(parseFloat(result.currentBalance), currency)} balance, which is more than you have. No money moves either way.`,
          confirmLabel: "Deposit anyway",
          destructive: true,
        });
        if (proceed) await onDeposit(goal.id, amount, true);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't add the deposit");
    } finally {
      setDepositBusy(false);
    }
  }

  // Same over-balance warning as a deposit, only on an upward correction
  // (a downward one only ever frees up balance) - see
  // server/goals/goals.go's AdjustGoalProgress.
  async function handleAdjustProgress(newProgress: number) {
    setProgressBusy(true);
    try {
      const result = await onAdjustProgress(goal.id, newProgress);
      if ("needsConfirmation" in result) {
        const proceed = await confirm({
          title: "Reserve more than your balance?",
          description: `Your goals would hold ${formatPrice(parseFloat(result.resultingReserve), currency)} against a ${formatPrice(parseFloat(result.currentBalance), currency)} balance, which is more than you have. No money moves either way.`,
          confirmLabel: "Correct anyway",
          destructive: true,
        });
        if (!proceed) return;
        await onAdjustProgress(goal.id, newProgress, true);
      }
      setEditingProgress(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't correct progress");
    } finally {
      setProgressBusy(false);
    }
  }

  function handleIconSelect(selection: IconSelection) {
    onUpdate(goal.id, buildGoalEditPayload(goal, goalIconInputFromSelection(selection)));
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

  function handleScheduleMode(value: string) {
    if (value === "off") {
      onPauseSchedule(goal.id);
      return;
    }
    if (value === "auto") {
      onSetSchedule(goal.id, { mode: "auto", dayOfMonth: goal.schedule?.dayOfMonth ?? 1, active: true });
      return;
    }
    const amount = goal.schedule?.amount ?? goal.suggestedMonthlyPace;
    onSetSchedule(goal.id, {
      mode: "fixed",
      amount: amount ? parseFloat(amount) : 1,
      dayOfMonth: goal.schedule?.dayOfMonth ?? 1,
      active: true,
    });
  }

  // Mobile-first order: what you have, then adding money, then the
  // settings you rarely touch, then history. Settings sit in grouped
  // full-width rows (iOS Settings style) instead of a two-column form.
  return (
    <div className="flex min-w-0 flex-1 flex-col overflow-y-auto" onScroll={onScroll}>
      {confirmDialog}
      <SheetToolbar
        scrolled={scrolled}
        onClose={onClose}
        leading={<span className="pl-2 text-footnote text-muted-foreground">Goal</span>}
        menu={
          <>
            {!goal.completed && target != null && (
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
            {(goal.completed || target != null) && <DropdownMenuSeparator />}
            <DropdownMenuItem variant="destructive" onClick={handleDelete}>
              <Trash2 />
              Delete goal
            </DropdownMenuItem>
          </>
        }
      />
      <div className="mx-auto flex w-full max-w-xl flex-col gap-7 px-5 pb-8 pt-4 md:px-8">
        <div className="flex items-start justify-between gap-4">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <button
              type="button"
              onClick={() => setIconPickerOpen(true)}
              aria-label="Choose icon"
              className="rounded-xl transition-transform active:scale-95"
            >
              <GoalIcon
                iconKey={goal.iconKey}
                customIconId={goal.customIconId}
                size="lg"
                className={goal.completed ? "opacity-50" : undefined}
              />
            </button>
            <div className="flex min-w-0 flex-col gap-0.5">
              <InlineEditableText
                value={goal.name}
                onSave={(name) => onUpdate(goal.id, buildGoalEditPayload(goal, { name }))}
                ariaLabel="Goal name"
                className="truncate text-title2 font-semibold tracking-tight text-foreground"
                appearance="plain"
              />
              {goal.completed && <Badge variant="secondary" className="self-start">Done</Badge>}
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-2.5">
          {editingProgress ? (
            <GoalProgressEditor
              goal={goal}
              busy={progressBusy}
              onSave={handleAdjustProgress}
              onCancel={() => setEditingProgress(false)}
            />
          ) : (
            <div className="group/row flex items-baseline justify-between gap-3">
              <span className="flex items-center gap-1.5 text-title1 font-semibold tabular-nums tracking-tight text-foreground">
                <AnimatedNumber value={progress} currency={currency} delay={0.15} />
                <RowEditButton onClick={() => setEditingProgress(true)} />
              </span>
              {target != null && (
                <span className="text-footnote tabular-nums text-muted-foreground">of {formatPrice(target, currency)}</span>
              )}
            </div>
          )}
          {target != null && !goal.completed && (
            <GoalProgressBar progress={progress} target={target} className="h-2 w-full" />
          )}
          {caption && <p className="text-footnote leading-relaxed text-muted-foreground">{caption}</p>}
        </div>

        {!goal.completed && (
          <DepositField
            currency={currency}
            suggested={goal.suggestedMonthlyPace ? parseFloat(goal.suggestedMonthlyPace) : null}
            busy={depositBusy}
            onDeposit={handleDeposit}
          />
        )}

        {!goal.completed && (
          <SettingsGroup>
            <PropertyRow label="Auto-save" icon={Repeat}>
              <InlineEditableSelect
                value={scheduleOn ? goal.schedule!.mode : "off"}
                options={[
                  { value: "off", label: "Off" },
                  { value: "fixed", label: "Fixed" },
                  ...((target != null && goal.targetDate) || (scheduleOn && goal.schedule!.mode === "auto") ? [{ value: "auto", label: "Automatic" }] : []),
                ]}
                onSave={handleScheduleMode}
                ariaLabel="Auto-save"
              />
            </PropertyRow>
            {scheduleOn && goal.schedule!.mode === "fixed" && (
              <PropertyRow label="Amount" icon={Banknote}>
                <InlineEditableText
                  value={goal.schedule!.amount ?? ""}
                  displayValue={goal.schedule!.amount ? formatPrice(parseFloat(goal.schedule!.amount), currency) : undefined}
                  type="number"
                  parse={(raw) => {
                    const trimmed = raw.trim();
                    const parsed = Number(trimmed);
                    return trimmed === "" || Number.isNaN(parsed) || parsed <= 0 ? null : trimmed;
                  }}
                  onSave={(amount) =>
                    onSetSchedule(goal.id, {
                      mode: "fixed",
                      amount: parseFloat(amount),
                      dayOfMonth: goal.schedule!.dayOfMonth,
                      active: true,
                    })
                  }
                  ariaLabel="Auto-save amount"
                />
              </PropertyRow>
            )}
            {scheduleOn && goal.schedule!.mode === "auto" && (
              <PropertyRow label="Amount" icon={Banknote}>
                <span className="tabular-nums">
                  {goal.schedule!.amount ? formatPrice(parseFloat(goal.schedule!.amount), currency) : "Nothing needed"}
                </span>
              </PropertyRow>
            )}
            {scheduleOn && (
              <PropertyRow label="Day of the month" icon={CalendarClock}>
                <InlineEditableSelect
                  value={String(goal.schedule!.dayOfMonth)}
                  options={DAY_OPTIONS.map((d) => ({ value: String(d), label: ordinal(d) }))}
                  onSave={(day) =>
                    onSetSchedule(goal.id, {
                      mode: goal.schedule!.mode,
                      amount: goal.schedule!.mode === "fixed" ? parseFloat(goal.schedule!.amount ?? "0") : undefined,
                      dayOfMonth: parseInt(day, 10),
                      active: true,
                    })
                  }
                  ariaLabel="Auto-save day"
                />
              </PropertyRow>
            )}
            {scheduleOn && goal.schedule!.mode === "auto" && (
              <SettingsNote>Adjusts by itself as you save or the date gets closer.</SettingsNote>
            )}
            {scheduleOn && <SettingsNote>Changes apply from the next auto-save date.</SettingsNote>}
          </SettingsGroup>
        )}

        <SettingsGroup>
          <PropertyRow label="Target" icon={Target}>
            <InlineEditableText
              value={goal.target ?? ""}
              displayValue={target != null ? formatPrice(target, currency) : undefined}
              type="number"
              emptyLabel="No target"
              parse={(raw) => {
                const trimmed = raw.trim();
                if (trimmed === "") return "";
                const parsed = Number(trimmed);
                return Number.isNaN(parsed) || parsed < 0 ? null : trimmed;
              }}
              onSave={(value) => {
                const newTarget = value === "" ? undefined : Number(value);
                onUpdate(
                  goal.id,
                  buildGoalEditPayload(goal, {
                    target: newTarget,
                    // A date needs a target - clearing the amount clears the date too.
                    targetDate: newTarget != null ? goal.targetDate : undefined,
                  }),
                );
              }}
              ariaLabel="Target amount"
            />
          </PropertyRow>
          {target != null && (
            <PropertyRow label="Target date" icon={CalendarDays}>
              <DateField
                value={goal.targetDate ?? ""}
                min={toISO(new Date())}
                yearsAhead={GOAL_YEARS_AHEAD}
                placeholder="No date"
                clearable
                onChange={(targetDate) => onUpdate(goal.id, buildGoalEditPayload(goal, { targetDate: targetDate || undefined }))}
                ariaLabel="Target date"
                className="h-9 w-44 text-callout md:text-callout"
              />
            </PropertyRow>
          )}
        </SettingsGroup>

        {goal.contributions.length > 0 && <GoalHistory contributions={goal.contributions} currency={currency} />}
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
  total: number;
  entries: GoalContribution[];
  correction: number;
};

// Deposits grouped by month, newest first. Corrections (progress edits) are
// bookkeeping, not money anyone saved, so each month folds them into one
// net line instead of listing every edit.
function groupHistory(contributions: GoalContribution[]): HistoryMonth[] {
  const byMonth = new Map<string, HistoryMonth>();
  for (const c of contributions) {
    const key = c.occurredAt.slice(0, 7);
    let month = byMonth.get(key);
    if (!month) {
      const [y, m] = key.split("-").map(Number);
      month = {
        key,
        label: new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: "long", year: "numeric" }),
        total: 0,
        entries: [],
        correction: 0,
      };
      byMonth.set(key, month);
    }
    const amount = parseFloat(c.amount);
    month.total += amount;
    if (c.source === "adjustment") month.correction += amount;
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

function GoalHistory({ contributions, currency }: { contributions: GoalContribution[]; currency: string }) {
  const months = groupHistory(contributions);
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
    <section className="flex flex-col gap-2">
      <h3 className="text-footnote font-medium text-muted-foreground">History</h3>
      <div className="flex flex-col divide-y divide-border/60">
        {months.map((m) => {
          const expanded = open.has(m.key);
          return (
            <div key={m.key}>
              <button
                type="button"
                onClick={() => toggle(m.key)}
                aria-expanded={expanded}
                className="flex min-h-12 w-full items-center justify-between gap-4 py-2.5 text-left text-callout"
              >
                <span className="text-foreground">{m.label}</span>
                <span className="flex items-center gap-2 tabular-nums text-muted-foreground">
                  {signed(m.total, currency)}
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
                  {m.entries.map((c) => (
                    <li key={c.id} className="flex justify-between gap-3">
                      <span className="text-muted-foreground">
                        {shortDate(c.occurredAt)} · {c.source === "scheduled" ? "Auto-saved" : "Deposit"}
                      </span>
                      <span className="text-foreground">{signed(parseFloat(c.amount), currency)}</span>
                    </li>
                  ))}
                  {Math.abs(m.correction) >= 0.005 && (
                    <li className="flex justify-between gap-3">
                      <span className="text-muted-foreground">Corrections</span>
                      <span className={m.correction < 0 ? "text-destructive" : "text-foreground"}>
                        {signed(m.correction, currency)}
                      </span>
                    </li>
                  )}
                </motion.ul>
              )}
              </AnimatePresence>
            </div>
          );
        })}
      </div>
    </section>
  );
}
