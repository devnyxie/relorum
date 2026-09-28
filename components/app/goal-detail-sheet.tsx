"use client";

import { useState } from "react";
import { Check, Loader2, Trash2, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { CloseButton } from "@/components/ui/close-button";
import { useConfirm } from "@/lib/use-confirm";
import { formatPrice } from "@/lib/domain";
import { goalIconInputFromSelection } from "@/lib/goal-icon-selection";
import { IconSelection } from "@/lib/icon-selection";
import type { Goal, GoalIconInput, NeedsConfirmation } from "@/lib/goals-api";
import { GoalIcon } from "./goal-icon";
import { GoalProgressBar } from "./goal-progress-bar";
import { DAY_OPTIONS } from "./goal-schedule-fields";
import { IconPickerModal } from "./icon-picker-modal";
import { InlineEditableSelect, InlineEditableText } from "./inline-editable";
import { PropertyRow, RowEditButton } from "./item-detail-shared";
import { ItemDetailSheet } from "./item-detail-sheet";

type GoalEditPayload = { name: string; target?: number; targetDate?: string } & GoalIconInput;
type SetScheduleInput = { mode: "fixed" | "auto"; amount?: number; dayOfMonth: number; active: boolean };

// Same sheet as items' detail (item-detail-sheet.tsx) - a floating side
// panel on desktop, a bottom sheet with a swipe handle on phone width,
// picked by the sheet itself. Unlike items, a goal has no standalone route
// to intercept - nothing deep-links to a single goal yet - so this is
// driven by plain state (use-goals.ts's viewingGoalId) the same way
// LogEventModal/GoalFormModal already are, rather than a @modal route.
export function GoalDetailSheet({
  goal,
  currency,
  onClose,
  onDeposit,
  onAdjustProgress,
  onUpdate,
  onSetSchedule,
  onRemoveSchedule,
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
  onRemoveSchedule: (id: string) => Promise<void>;
  onComplete: (id: string) => Promise<void>;
  onReopen: (id: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}) {
  return (
    <ItemDetailSheet open onOpenChange={(open) => !open && onClose()} title={goal.name}>
      <GoalDetailBody
        goal={goal}
        currency={currency}
        onClose={onClose}
        onDeposit={onDeposit}
        onAdjustProgress={onAdjustProgress}
        onUpdate={onUpdate}
        onSetSchedule={onSetSchedule}
        onRemoveSchedule={onRemoveSchedule}
        onComplete={onComplete}
        onReopen={onReopen}
        onDelete={onDelete}
      />
    </ItemDetailSheet>
  );
}

function ordinal(day: number): string {
  if (day > 3 && day < 21) return `${day}th`;
  switch (day % 10) {
    case 1:
      return `${day}st`;
    case 2:
      return `${day}nd`;
    case 3:
      return `${day}rd`;
    default:
      return `${day}th`;
  }
}

function paceCaption(goal: Goal, currency: string): string | null {
  if (goal.completed) return null;
  if (goal.nextContribution) {
    const amount = formatPrice(parseFloat(goal.nextContribution.amount), currency);
    return `${amount} auto-saves on the ${ordinal(new Date(goal.nextContribution.date).getDate())}`;
  }
  if (goal.suggestedMonthlyPace) {
    return `About ${formatPrice(parseFloat(goal.suggestedMonthlyPace), currency)} a month to hit your date`;
  }
  return null;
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
        <input
          type="number"
          inputMode="decimal"
          min={0}
          step="0.01"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder={`Amount (${currency})`}
          className="h-11 min-w-0 flex-1 rounded-lg border border-border bg-card px-3 text-[15px] text-foreground placeholder:text-faint focus:border-accent focus:outline-none"
        />
        <Button type="submit" size="lg" disabled={busy || !valid} className="h-11 px-5">
          {busy && <Loader2 className="size-3.5 animate-spin" />}
          Deposit
        </Button>
      </div>
      {suggested != null && (
        <button
          type="button"
          onClick={() => setAmount(suggested.toFixed(2))}
          className="self-start rounded-full border border-border px-2.5 py-1 text-[12px] text-muted-foreground transition-colors hover:border-accent hover:text-accent"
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
      <input
        autoFocus
        type="number"
        min={0}
        step="0.01"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        className="w-full rounded-md border border-border bg-card px-2 py-1.5 text-[13px] text-foreground focus:border-accent focus:outline-none"
      />
      <div className="flex gap-1.5">
        <button
          type="button"
          disabled={!valid || busy}
          onClick={() => onSave(parsed)}
          className="flex-1 rounded-md bg-accent py-1.5 text-[12px] font-medium text-accent-foreground transition-opacity hover:opacity-90 disabled:opacity-40"
        >
          {busy && <Loader2 className="mr-1 inline size-3 animate-spin" />}
          Save
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="flex-1 rounded-md border border-border py-1.5 text-[12px] text-muted-foreground hover:bg-card"
        >
          Cancel
        </button>
      </div>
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
  onRemoveSchedule,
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
  onRemoveSchedule: (id: string) => Promise<void>;
  onComplete: (id: string) => Promise<void>;
  onReopen: (id: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}) {
  const { confirm, dialog: confirmDialog } = useConfirm();
  const [depositBusy, setDepositBusy] = useState(false);
  const [progressBusy, setProgressBusy] = useState(false);
  const [editingProgress, setEditingProgress] = useState(false);
  const [iconPickerOpen, setIconPickerOpen] = useState(false);
  const progress = parseFloat(goal.progress);
  const target = goal.target != null ? parseFloat(goal.target) : null;
  const caption = paceCaption(goal, currency);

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
          description: `Your goals would hold ${formatPrice(parseFloat(result.resultingReserve), currency)} against a ${formatPrice(parseFloat(result.currentBalance), currency)} balance, so Safe to spend goes negative. No money moves either way.`,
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
          description: `Your goals would hold ${formatPrice(parseFloat(result.resultingReserve), currency)} against a ${formatPrice(parseFloat(result.currentBalance), currency)} balance, so Safe to spend goes negative. No money moves either way.`,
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

  const showActions = target != null || goal.completed;

  return (
    <div className="flex min-w-0 flex-1 flex-col overflow-y-auto">
      {confirmDialog}
      <div className="mx-auto flex w-full max-w-xl flex-col gap-6 px-5 py-6 md:px-8 md:py-8">
        {/* Icon-then-title, Close as the only header action - same shape as
            item-detail-body.tsx; Delete lives in its own danger zone below,
            never next to Close where a mis-tap could delete in passing.
            Both icon and name are inline-editable here now, the same
            Notion-style "no separate edit modal" rule items already
            follow - there used to be an Edit button opening a form for
            this. */}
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
                className="truncate text-[20px] font-semibold tracking-tight text-foreground"
              />
              {goal.completed && (
                <span className="text-[12px] font-medium text-muted-foreground">Done</span>
              )}
            </div>
          </div>
          <CloseButton onClick={onClose} className="mt-1" />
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
              <span className="flex items-center gap-1.5 text-[26px] font-semibold tabular-nums tracking-tight text-foreground">
                {formatPrice(progress, currency)}
                <RowEditButton onClick={() => setEditingProgress(true)} />
              </span>
              {target != null && (
                <span className="text-[13px] tabular-nums text-muted-foreground">
                  of {formatPrice(target, currency)}
                </span>
              )}
            </div>
          )}
          {target != null && !goal.completed && (
            <GoalProgressBar progress={progress} target={target} className="h-2 w-full" />
          )}
          {caption && <p className="text-[13px] text-muted-foreground">{caption}</p>}
        </div>

        {!goal.completed && (
          <DepositField
            currency={currency}
            suggested={goal.suggestedMonthlyPace ? parseFloat(goal.suggestedMonthlyPace) : null}
            busy={depositBusy}
            onDeposit={handleDeposit}
          />
        )}

        <div className="flex flex-col divide-y divide-border/60">
          <PropertyRow label="Target">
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
                    // A date needs a target - clearing the amount clears
                    // the date row below with it rather than leaving a
                    // dangling date on a goal with no cap anymore.
                    targetDate: newTarget != null ? goal.targetDate : undefined,
                  }),
                );
              }}
              ariaLabel="Target amount"
            />
          </PropertyRow>
          {target != null && (
            <PropertyRow label="Target date">
              <InlineEditableText
                value={goal.targetDate ?? ""}
                type="date"
                emptyLabel="No date"
                parse={(raw) => raw.trim()}
                onSave={(targetDate) =>
                  onUpdate(goal.id, buildGoalEditPayload(goal, { targetDate: targetDate || undefined }))
                }
                ariaLabel="Target date"
              />
            </PropertyRow>
          )}
          <PropertyRow label="Auto-save">
            {/* Off/On/Auto, reading straight from the server's mode now -
                On is a fixed number you commit to; Auto is never a stored
                number at all, it's goal.suggestedMonthlyPace's own live
                formula, so it keeps adjusting on its own. Auto is only
                offered once there's actually a target + date to derive a
                pace from. */}
            <InlineEditableSelect
              value={!goal.schedule ? "off" : goal.schedule.mode}
              options={[
                { value: "off", label: "Off" },
                { value: "fixed", label: "On" },
                ...(target != null && goal.targetDate ? [{ value: "auto", label: "Auto" }] : []),
              ]}
              onSave={(value) => {
                if (value === "off") {
                  onRemoveSchedule(goal.id);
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
              }}
              ariaLabel="Auto-save"
            />
          </PropertyRow>
          {goal.schedule?.mode === "fixed" && (
            <PropertyRow label="Auto-save amount">
              <div className="flex flex-col gap-1">
                <InlineEditableText
                  value={goal.schedule.amount ?? ""}
                  displayValue={goal.schedule.amount ? formatPrice(parseFloat(goal.schedule.amount), currency) : undefined}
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
                {/* Advisory only - never blocks committing a lower amount,
                    that's a legitimate choice, not an error. */}
                {goal.suggestedMonthlyPace &&
                  goal.schedule.amount != null &&
                  parseFloat(goal.schedule.amount) < parseFloat(goal.suggestedMonthlyPace) && (
                    <span className="text-[11px]" style={{ color: "var(--expected-spend)" }}>
                      At this pace you&apos;d fall short of {formatPrice(target!, currency)} by {goal.targetDate}.
                    </span>
                  )}
              </div>
            </PropertyRow>
          )}
          {goal.schedule?.mode === "auto" && (
            <PropertyRow label="Auto-save amount">
              <div className="flex flex-col gap-0.5">
                <span>
                  {goal.schedule.amount ? formatPrice(parseFloat(goal.schedule.amount), currency) : "—"}
                </span>
                <span className="text-[11px] text-muted-foreground">
                  {goal.schedule.amount
                    ? "Adjusts automatically as you save or the date gets closer."
                    : "Nothing to auto-save yet - already met, or no target set."}
                </span>
              </div>
            </PropertyRow>
          )}
          {goal.schedule && (
            <PropertyRow label="Auto-save day">
              <InlineEditableSelect
                value={String(goal.schedule.dayOfMonth)}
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
        </div>

        {showActions && (
          <div className="flex flex-wrap gap-2">
            {!goal.completed && target != null && (
              <Button variant="outline" size="sm" onClick={() => onComplete(goal.id)}>
                <Check />
                Mark done
              </Button>
            )}
            {goal.completed && (
              <Button variant="outline" size="sm" onClick={() => onReopen(goal.id)}>
                <Undo2 />
                Reopen
              </Button>
            )}
          </div>
        )}

        {goal.contributions.length > 0 && (
          <div className="flex flex-col gap-2">
            <h2 className="text-[11px] font-medium uppercase tracking-widest text-faint">
              Deposits
            </h2>
            <ul className="flex flex-col gap-1.5 text-[13px] tabular-nums text-muted-foreground">
              {[...goal.contributions].reverse().map((c) => {
                const amount = parseFloat(c.amount);
                const negative = amount < 0;
                return (
                  <li key={c.id} className="flex justify-between gap-3">
                    <span>
                      {c.occurredAt}
                      {c.source === "scheduled" && ", auto-saved"}
                      {c.source === "adjustment" && ", correction"}
                    </span>
                    <span className={negative ? "text-destructive" : "text-foreground"}>
                      {negative ? "−" : "+"}
                      {formatPrice(Math.abs(amount), currency)}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        <div className="flex items-center justify-between gap-4 rounded-xl bg-destructive/5 p-4">
          <div className="flex flex-col gap-0.5">
            <span className="text-[13px] font-medium text-foreground">Delete this goal</span>
            <span className="text-[12px] text-muted-foreground">This can&apos;t be undone.</span>
          </div>
          <Button variant="destructive" size="sm" onClick={handleDelete}>
            <Trash2 className="h-3.5 w-3.5" />
            Delete
          </Button>
        </div>
      </div>
      <IconPickerModal
        open={iconPickerOpen}
        onClose={() => setIconPickerOpen(false)}
        onSelect={handleIconSelect}
        currentIconKey={goal.iconKey}
        currentCustomIconId={goal.customIconId}
      />
    </div>
  );
}
