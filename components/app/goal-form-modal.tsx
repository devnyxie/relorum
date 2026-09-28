"use client";

import { useEffect, useState } from "react";
import { Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/lib/auth-context";
import { formatPrice } from "@/lib/domain";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogClose, DialogBody } from "@/components/ui/dialog";
import { Field } from "./item-form-field";
import { IconPickerModal } from "./icon-picker-modal";
import { GoalIcon } from "./goal-icon";
import { GoalScheduleFields, type ScheduleMode } from "./goal-schedule-fields";
import { goalIconInputFromSelection } from "@/lib/goal-icon-selection";
import { IconSelection } from "@/lib/icon-selection";
import type { Goal, GoalIconInput } from "@/lib/goals-api";

// A quick client-side estimate of the monthly pace a target date implies,
// used only to pre-fill the auto-save amount before the goal even exists
// (the authoritative version - suggestedMonthlyPace - is server-computed
// and recalculated live once the goal is real; see server/goals/goals.go).
function estimateMonthlyPace(target: number, targetDate: string): number | null {
  const now = new Date();
  const due = new Date(targetDate);
  let months = (due.getFullYear() - now.getFullYear()) * 12 + (due.getMonth() - now.getMonth());
  if (due.getDate() < now.getDate()) months -= 1;
  if (months < 1) months = 1;
  return target > 0 ? target / months : null;
}

// Creation only - mounted once in AppShell (see app/(app)/layout.tsx),
// driven by app-state's addGoalOpen so it can be opened from the Home
// widget, the Expenses "safe to spend" hint, or the Goals page alike.
// There's no edit mode here (there used to be): an existing goal is edited
// inline in its own detail sheet (goal-detail-sheet.tsx), the same "no
// separate edit modal" rule items already follow - this is goals'
// add-item-modal.tsx, not a form that doubles as an editor. Re-seeds on
// every open (same reasoning as add-item-modal.tsx) since Base UI's Dialog
// stays mounted across opens/closes.
export function GoalFormModal({
  open,
  onClose,
  onCreate,
  onSetSchedule,
}: {
  open: boolean;
  onClose: () => void;
  onCreate: (
    input: { name: string; target?: number; targetDate?: string } & GoalIconInput,
  ) => Promise<Goal>;
  onSetSchedule: (
    id: string,
    input: { mode: "fixed" | "auto"; amount?: number; dayOfMonth: number; active: boolean },
  ) => Promise<Goal>;
}) {
  const { user } = useAuth();
  const currency = user?.currency || "USD";
  const [name, setName] = useState("");
  const [iconKey, setIconKey] = useState<string | undefined>(undefined);
  const [customIconId, setCustomIconId] = useState<string | undefined>(undefined);
  const [target, setTarget] = useState("");
  const [targetDate, setTargetDate] = useState("");
  const [scheduleMode, setScheduleMode] = useState<ScheduleMode>("off");
  const [scheduleAmount, setScheduleAmount] = useState("");
  const [scheduleDay, setScheduleDay] = useState(1);
  const [busy, setBusy] = useState(false);
  const [iconPickerOpen, setIconPickerOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName("");
    setIconKey(undefined);
    setCustomIconId(undefined);
    setTarget("");
    setTargetDate("");
    setScheduleMode("off");
    setScheduleAmount("");
    setScheduleDay(1);
  }, [open]);

  // Once a target amount and date are both filled in (and there's no
  // schedule amount yet - never override something the user already
  // typed), quietly pre-fill the "On" amount with the implied pace, so
  // switching from Auto to a fixed number starts from a sane value
  // instead of blank.
  useEffect(() => {
    if (scheduleAmount.trim() !== "") return;
    const t = parseFloat(target);
    if (Number.isNaN(t) || t <= 0 || targetDate.trim() === "") return;
    const estimate = estimateMonthlyPace(t, targetDate);
    if (estimate != null) setScheduleAmount(estimate.toFixed(2));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target, targetDate]);

  // Checked as the user types, not only on Save (apple-design: validate
  // inline) - Save just stays disabled until this is true, mirroring
  // add-item-modal.tsx's canSave. The target date input is already
  // disabled while target is empty, so "a date needs a target" can't
  // actually be reached through the UI and needs no separate check here.
  const trimmedName = name.trim();
  const targetEntered = target.trim() !== "";
  const targetValue = targetEntered ? parseFloat(target) : undefined;
  const targetValid = !targetEntered || (targetValue !== undefined && !Number.isNaN(targetValue) && targetValue >= 0);
  const autoAvailable = targetValue != null && targetValue > 0 && targetDate.trim() !== "";
  const suggestedPace =
    targetValue != null && targetValue > 0 && targetDate.trim() !== ""
      ? estimateMonthlyPace(targetValue, targetDate)
      : null;
  const scheduleValue = parseFloat(scheduleAmount);
  const scheduleValid = scheduleMode !== "fixed" || (!Number.isNaN(scheduleValue) && scheduleValue > 0);
  const canSave = trimmedName.length > 0 && targetValid && scheduleValid;

  // "Auto" isn't offered once autoAvailable goes false (target/date
  // cleared after picking it) - fall back to Off rather than leave a
  // selection pointing at an option that's no longer on the list.
  useEffect(() => {
    if (scheduleMode === "auto" && !autoAvailable) setScheduleMode("off");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoAvailable]);

  // Advisory only - never blocks Save. A fixed amount below the pace
  // needed to hit the target on time is a legitimate choice (life is
  // more expensive some months), not an error.
  const amountWarning =
    scheduleMode === "fixed" && suggestedPace != null && !Number.isNaN(scheduleValue) && scheduleValue > 0 && scheduleValue < suggestedPace
      ? `At this pace you'd be short - about ${formatPrice(suggestedPace, currency)} a month gets you there by ${targetDate}.`
      : undefined;

  async function handleSave() {
    if (!canSave) return;

    setBusy(true);
    try {
      const created = await onCreate({
        name: trimmedName,
        iconKey,
        customIconId,
        target: targetValue,
        targetDate: targetValue != null ? targetDate.trim() || undefined : undefined,
      });

      if (scheduleMode !== "off") {
        await onSetSchedule(created.id, {
          mode: scheduleMode,
          amount: scheduleMode === "fixed" ? parseFloat(scheduleAmount) : undefined,
          dayOfMonth: scheduleDay,
          active: true,
        });
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't save this goal");
    } finally {
      setBusy(false);
    }
  }

  function handleIconSelect(selection: IconSelection) {
    const patch = goalIconInputFromSelection(selection);
    setIconKey(patch.iconKey);
    setCustomIconId(patch.customIconId);
  }

  return (
    <>
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent size="md">
        <DialogHeader>
          <DialogTitle>New goal</DialogTitle>
          <DialogClose>
            <X className="h-4 w-4" />
          </DialogClose>
        </DialogHeader>

        <DialogBody>
          <div className="grid grid-cols-[1fr_4.5rem] gap-2">
            <Field label="Name">
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="iPhone, Car, Apartment..."
                className="h-9 w-full rounded-md border border-border bg-card px-2.5 text-[13px] text-foreground placeholder:text-faint focus:border-accent focus:outline-none"
              />
            </Field>
            <Field label="Icon">
              <button
                type="button"
                onClick={() => setIconPickerOpen(true)}
                aria-label="Choose icon"
                className="flex h-9 w-9 items-center justify-center rounded-md border border-border bg-card transition-colors hover:bg-raised"
              >
                <GoalIcon iconKey={iconKey} customIconId={customIconId} size="sm" bare />
              </button>
            </Field>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <Field
              label="Target amount (optional)"
              error={targetEntered && !targetValid ? "Enter a valid amount" : undefined}
            >
              <input
                type="number"
                min={0}
                step="0.01"
                value={target}
                onChange={(e) => setTarget(e.target.value)}
                placeholder="No cap"
                className="h-9 w-full rounded-md border border-border bg-card px-2.5 text-[13px] text-foreground placeholder:text-faint focus:border-accent focus:outline-none"
              />
            </Field>
            <Field label="Target date (optional)">
              <input
                type="date"
                value={targetDate}
                onChange={(e) => setTargetDate(e.target.value)}
                disabled={target.trim() === ""}
                className="h-9 w-full rounded-md border border-border bg-card px-2.5 text-[13px] text-foreground focus:border-accent focus:outline-none disabled:opacity-50"
              />
            </Field>
          </div>
          <p className="-mt-1 text-[11px] text-muted-foreground">
            {target.trim() && targetDate.trim()
              ? "A suggested monthly pace will show up on the goal, recalculated as you deposit or fall behind."
              : "No date means no pressure - just accumulate freely, with no suggested pace."}
          </p>

          <p className="text-[11px] leading-snug text-muted-foreground">
            This app can only read your bank, never move money - a deposit just reserves
            that amount from your real balance.
          </p>

          <GoalScheduleFields
            mode={scheduleMode}
            onModeChange={setScheduleMode}
            autoAvailable={autoAvailable}
            suggestedPace={suggestedPace}
            currency={currency}
            scheduleAmount={scheduleAmount}
            onScheduleAmountChange={setScheduleAmount}
            amountWarning={amountWarning}
            scheduleDay={scheduleDay}
            onScheduleDayChange={setScheduleDay}
            scheduleValid={scheduleValid}
          />

          <div className="flex shrink-0 gap-2 pt-1">
            <Button variant="outline" onClick={onClose} disabled={busy} className="flex-1">
              Cancel
            </Button>
            <Button onClick={handleSave} disabled={busy || !canSave} className="flex-2">
              {busy && <Loader2 className="size-3.5 animate-spin" />}
              Save
            </Button>
          </div>
        </DialogBody>
      </DialogContent>
    </Dialog>
    <IconPickerModal
      open={iconPickerOpen}
      onClose={() => setIconPickerOpen(false)}
      onSelect={handleIconSelect}
      currentIconKey={iconKey}
      currentCustomIconId={customIconId}
    />
    </>
  );
}
