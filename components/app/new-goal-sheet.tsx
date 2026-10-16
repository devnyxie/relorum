"use client";

import { useEffect, useState } from "react";
import { Banknote, CalendarClock, CalendarDays, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InputGroup, InputGroupInput } from "@/components/ui/input-group";
import { MoneyAddon } from "./money-addon";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { PropertyRow } from "@/components/ui/property-row";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useAuth, useCurrency } from "@/lib/auth-context";
import { currencyAffix, formatPrice, fromISO, toISO } from "@/lib/domain";
import { cn } from "@/lib/utils";
import { DAY_OPTIONS, ordinal, type ScheduleMode } from "@/lib/goal-pace";
import { goalIconInputFromSelection } from "@/lib/goal-icon-selection";
import { IconSelection } from "@/lib/icon-selection";
import { GOAL_YEARS_AHEAD, type Goal, type GoalIconInput } from "@/lib/goals-api";
import { GoalIcon } from "./goal-icon";
import { IconPickerModal } from "./icon-picker-modal";
import { ItemDetailSheet } from "./item-detail-sheet";
import { SettingsGroup } from "./settings-group";
import { SheetToolbar, useScrolled } from "./sheet-toolbar";
import { DateField } from "@/components/app/date-field";

// A quick client-side estimate of the monthly pace a target date implies,
// only for the form before the goal exists. The authoritative
// suggestedMonthlyPace is computed server-side once it does.
function estimateMonthlyPace(target: number, targetDate: string): number | null {
  const now = new Date();
  const due = fromISO(targetDate);
  let months = (due.getFullYear() - now.getFullYear()) * 12 + (due.getMonth() - now.getMonth());
  if (due.getDate() < now.getDate()) months -= 1;
  if (months < 1) months = 1;
  return target > 0 ? target / months : null;
}

// Creation only - mounted once in AppShell (app/(app)/layout.tsx), driven by
// app-state's addGoalOpen. Existing goals are edited in goal-detail-sheet.tsx.
// Same sheet container as the goal and Flexible sheets: a bottom sheet on
// phones, a side panel on desktop. Re-seeds every time it opens.
export function NewGoalSheet({
  open,
  onClose,
  onCreate,
  onSetSchedule,
}: {
  open: boolean;
  onClose: () => void;
  onCreate: (input: { name: string; target?: number; targetDate?: string } & GoalIconInput) => Promise<Goal>;
  onSetSchedule: (
    id: string,
    input: { mode: "fixed" | "auto"; amount?: number; dayOfMonth: number; active: boolean },
  ) => Promise<Goal>;
}) {
  const { user } = useAuth();
  const currency = useCurrency();
  const symbol = currencyAffix(currency);
  const { scrolled, onScroll } = useScrolled();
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

  const trimmedName = name.trim();
  const targetValue = target.trim() === "" ? undefined : parseFloat(target);
  const targetValid = targetValue === undefined || (!Number.isNaN(targetValue) && targetValue >= 0);
  const hasTarget = targetValue !== undefined && targetValid && targetValue > 0;
  const suggestedPace = hasTarget && targetDate.trim() !== "" ? estimateMonthlyPace(targetValue!, targetDate) : null;
  const autoAvailable = suggestedPace !== null;

  // Pre-fill the fixed amount with the implied pace, never overriding
  // something the user already typed.
  useEffect(() => {
    if (scheduleAmount.trim() === "" && suggestedPace != null) setScheduleAmount(suggestedPace.toFixed(2));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [suggestedPace]);

  // "Automatic" disappears when the target or date is cleared - fall back to Off.
  useEffect(() => {
    if (scheduleMode === "auto" && !autoAvailable) setScheduleMode("off");
  }, [autoAvailable, scheduleMode]);

  const scheduleValue = parseFloat(scheduleAmount);
  const scheduleValid = scheduleMode !== "fixed" || (!Number.isNaN(scheduleValue) && scheduleValue > 0);
  const canSave = trimmedName.length > 0 && targetValid && scheduleValid && !busy;

  const targetHint = !hasTarget
    ? "Optional. Leave it empty to save without a limit."
    : suggestedPace === null
      ? "Add a date to see how much to save each month."
      : `That's about ${formatPrice(suggestedPace, currency)} a month.`;

  const scheduleNote =
    scheduleMode === "fixed" && suggestedPace != null && !Number.isNaN(scheduleValue) && scheduleValue < suggestedPace
      ? { warn: true, text: `At this amount you'd miss your date. About ${formatPrice(suggestedPace, currency)} a month gets you there.` }
      : scheduleMode === "auto"
        ? { warn: false, text: "Adjusts by itself as you save or the date gets closer." }
        : scheduleMode === "fixed"
          ? { warn: false, text: "Shows on your calendar, then counts as a deposit on the day." }
          : null;

  async function handleSave() {
    if (!canSave) return;
    setBusy(true);
    try {
      const created = await onCreate({
        name: trimmedName,
        iconKey,
        customIconId,
        target: hasTarget ? targetValue : undefined,
        targetDate: hasTarget ? targetDate.trim() || undefined : undefined,
      });
      if (scheduleMode !== "off") {
        await onSetSchedule(created.id, {
          mode: scheduleMode,
          amount: scheduleMode === "fixed" ? scheduleValue : undefined,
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
    setIconPickerOpen(false);
  }

  return (
    <>
      <ItemDetailSheet open={open} onOpenChange={(o) => !o && onClose()} title="New goal">
        <form
          className="flex min-h-0 min-w-0 flex-1 flex-col"
          onSubmit={(e) => {
            e.preventDefault();
            handleSave();
          }}
        >
          <div className="min-h-0 flex-1 overflow-y-auto" onScroll={onScroll}>
            <SheetToolbar
              scrolled={scrolled}
              onClose={onClose}
              leading={<span className="pl-2 text-footnote text-muted-foreground">New goal</span>}
            />
            <div className="mx-auto flex w-full max-w-xl flex-col gap-8 px-5 pb-8 pt-2 md:px-8">
              <div className="flex items-center gap-4">
                <button
                  type="button"
                  onClick={() => setIconPickerOpen(true)}
                  aria-label="Choose icon"
                  className="shrink-0 rounded-2xl transition-transform active:scale-95"
                >
                  <GoalIcon iconKey={iconKey} customIconId={customIconId} size="lg" />
                </button>
                <Input
                  id="new-goal-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Goal name"
                  aria-label="Goal name"
                  autoComplete="off"
                  data-large-field
                  className="h-auto min-w-0 flex-1 border-0 bg-transparent px-0 py-1 text-title2 font-semibold tracking-tight shadow-none focus-visible:ring-0 md:text-title2 dark:bg-transparent"
                />
              </div>

              <section className="flex flex-col gap-3">
                <label
                  htmlFor="new-goal-target"
                  className="flex cursor-text flex-col items-center gap-2 rounded-2xl border border-input bg-input/30 px-4 py-6 transition-colors focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50"
                >
                  <span className="text-caption font-medium text-muted-foreground">Target amount</span>
                  <span className="flex items-baseline justify-center gap-2 text-display font-semibold tracking-tight tabular-nums">
                    {symbol.position === "start" && <span className="text-muted-foreground">{symbol.symbol}</span>}
                    <Input
                      id="new-goal-target"
                      type="number"
                      inputMode="decimal"
                      min={0}
                      step="0.01"
                      aria-label="Target amount"
                      value={target}
                      onChange={(e) => setTarget(e.target.value)}
                      placeholder="0"
                      data-large-field
                      style={{ width: `${Math.max(target.length, 1) + 1}ch` }}
                      className="h-auto min-w-[2ch] border-0 bg-transparent p-0 text-center text-display font-semibold tracking-tight shadow-none focus-visible:ring-0 md:text-display dark:bg-transparent"
                    />
                    {symbol.position === "end" && <span className="text-muted-foreground">{symbol.symbol}</span>}
                  </span>
                </label>
                <p
                  className={cn(
                    "text-center text-caption leading-relaxed",
                    targetValid ? "text-muted-foreground" : "text-destructive",
                  )}
                >
                  {targetValid ? targetHint : "Enter an amount of zero or more."}
                </p>
                {hasTarget && (
                  <PropertyRow label="Target date" icon={CalendarDays}>
                    <DateField
                      id="new-goal-date"
                      min={toISO(new Date())}
                      yearsAhead={GOAL_YEARS_AHEAD}
                      ariaLabel="Target date"
                      placeholder="No date"
                      clearable
                      value={targetDate}
                      onChange={setTargetDate}
                      className="h-9 w-44 text-callout md:text-callout"
                    />
                  </PropertyRow>
                )}
              </section>

              <SettingsGroup
                title="Auto-save"
                footer={scheduleNote?.text}
                footerTone={scheduleNote?.warn ? "warning" : "muted"}
              >
                <div className="py-2">
                  <SegmentedControl
                    accent
                    value={scheduleMode}
                    onChange={setScheduleMode}
                    ariaLabel="Auto-save"
                    options={[
                      { value: "off", label: "Off" },
                      { value: "fixed", label: "Fixed" },
                      ...(autoAvailable ? [{ value: "auto" as const, label: "Automatic" }] : []),
                    ]}
                  />
                </div>
                {scheduleMode === "fixed" && (
                  <PropertyRow label="Amount" icon={Banknote}>
                    <InputGroup className="h-9 w-44">
                      <MoneyAddon currency={currency} />
                      <InputGroupInput
                        id="new-goal-schedule-amount"
                        type="number"
                        inputMode="decimal"
                        min={0}
                        step="0.01"
                        aria-label="Auto-save amount"
                        value={scheduleAmount}
                        onChange={(e) => setScheduleAmount(e.target.value)}
                        placeholder="0"
                      />
                    </InputGroup>
                  </PropertyRow>
                )}
                {scheduleMode === "auto" && suggestedPace != null && (
                  <PropertyRow label="Amount" icon={Banknote}>
                    <span className="tabular-nums">about {formatPrice(suggestedPace, currency)}</span>
                  </PropertyRow>
                )}
                {scheduleMode !== "off" && (
                  <PropertyRow label="Day" icon={CalendarClock}>
                    <NativeSelect
                      id="new-goal-schedule-day"
                      aria-label="Auto-save day"
                      value={scheduleDay}
                      onChange={(e) => setScheduleDay(parseInt(e.target.value, 10))}
                      className="h-9 w-44 text-callout md:text-callout"
                      data-base-ui-swipe-ignore
                    >
                      {DAY_OPTIONS.map((d) => (
                        <NativeSelectOption key={d} value={d}>
                          {ordinal(d)} of the month
                        </NativeSelectOption>
                      ))}
                    </NativeSelect>
                  </PropertyRow>
                )}
              </SettingsGroup>

              <p className="text-caption leading-relaxed text-muted-foreground">
                Nothing moves in your bank. A goal only sets part of your balance aside.
              </p>
            </div>
          </div>

          <div className="shrink-0 border-t border-border bg-surface/80 px-5 pt-3 pb-[calc(0.75rem+var(--safe-area-bottom))] backdrop-blur-xl md:px-8">
            <Button type="submit" size="lg" disabled={!canSave} className="h-12 w-full text-subhead">
              {busy && <Loader2 className="size-4 animate-spin" />}
              Create goal
            </Button>
          </div>
        </form>
      </ItemDetailSheet>
      <IconPickerModal
        name={name}
        open={iconPickerOpen}
        onClose={() => setIconPickerOpen(false)}
        onSelect={handleIconSelect}
        currentIconKey={iconKey}
        currentCustomIconId={customIconId}
      />
    </>
  );
}
