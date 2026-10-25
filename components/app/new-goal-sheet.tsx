"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InputGroup, InputGroupInput } from "@/components/ui/input-group";
import { MoneyAddon } from "./money-addon";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useAuth, usePrimaryCurrency } from "@/lib/auth-context";
import { currencyAffix, formatPrice, fromISO, toISO } from "@/lib/domain";
import { cn } from "@/lib/utils";
import type { ScheduleMode } from "@/lib/goal-pace";
import { goalIconInputFromSelection } from "@/lib/goal-icon-selection";
import { IconSelection } from "@/lib/icon-selection";
import { GOAL_YEARS_AHEAD, type Goal, type GoalIconInput, type ScheduleInput } from "@/lib/goals-api";
import { accountLabel } from "@/lib/accounts-api";
import { useAppState } from "@/lib/app-state";
import { useCurrencyOptions } from "@/lib/use-currency-options";
import { FieldSelect } from "./autosave-field";
import { SearchableSelect } from "./searchable-select";
import { GoalIcon } from "./goal-icon";
import { IconPickerModal } from "./icon-picker-modal";
import { DetailSheet } from "./detail-sheet";
import { SettingsRow, SettingsSection } from "./settings/settings-list";
import { SheetToolbar, useScrolled } from "./sheet-toolbar";
import { DateField } from "@/components/app/date-field";
import { DayOfMonthField } from "@/components/app/day-of-month-field";
import { numericInput } from "@/lib/numeric-input";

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
  onCreate: (input: { name: string; currency: string; target?: number; targetDate?: string } & GoalIconInput) => Promise<Goal>;
  onSetSchedule: (id: string, input: ScheduleInput) => Promise<Goal>;
}) {
  const { user } = useAuth();
  const primary = usePrimaryCurrency();
  const { accounts } = useAppState();
  const usable = accounts.filter((a) => !a.excluded);
  const [currency, setCurrency] = useState(primary);
  const [accountId, setAccountId] = useState<string | null>(null);
  const currencyOptions = useCurrencyOptions(currency);
  const symbol = currencyAffix(currency);
  // Auto-save sets money aside on one account: by default one in the goal's currency.
  const scheduleAccount =
    usable.find((a) => a.id === accountId) ?? usable.find((a) => a.currency === currency) ?? usable[0];
  const accountCurrency = scheduleAccount?.currency ?? currency;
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
    setCurrency(primary);
    setAccountId(null);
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

  // Pre-fill the fixed amount with the implied pace when it's in the same
  // currency, never overriding something the user already typed.
  useEffect(() => {
    if (scheduleAmount.trim() === "" && suggestedPace != null && accountCurrency === currency)
      setScheduleAmount(suggestedPace.toFixed(2));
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
    ? "Optional. Add one to set a target date and a monthly pace."
    : suggestedPace === null
      ? "Add a date to see how much to save each month."
      : `That's about ${formatPrice(suggestedPace, currency)} a month.`;

  const scheduleNote =
    scheduleMode === "fixed" && suggestedPace != null && accountCurrency === currency && !Number.isNaN(scheduleValue) && scheduleValue < suggestedPace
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
        currency,
        iconKey,
        customIconId,
        target: hasTarget ? targetValue : undefined,
        targetDate: hasTarget ? targetDate.trim() || undefined : undefined,
      });
      if (scheduleMode !== "off" && scheduleAccount) {
        await onSetSchedule(created.id, {
          accountId: scheduleAccount.id,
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
      <DetailSheet open={open} onOpenChange={(o) => !o && onClose()} title="New goal">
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
                      aria-label="Target amount"
                      value={target}
                      {...numericInput("decimal", setTarget)}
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
              </section>

              <SettingsSection>
                <SettingsRow label="Currency">
                  <SearchableSelect
                    id="new-goal-currency"
                    options={currencyOptions}
                    value={currency}
                    onChange={setCurrency}
                    searchPlaceholder="Search currencies"
                    className="w-44"
                  />
                </SettingsRow>
                <SettingsRow label="Target date">
                  <DateField
                    id="new-goal-date"
                    min={toISO(new Date())}
                    yearsAhead={GOAL_YEARS_AHEAD}
                    ariaLabel="Target date"
                    placeholder={hasTarget ? "No date" : "Add an amount first"}
                    disabled={!hasTarget}
                    clearable
                    value={hasTarget ? targetDate : ""}
                    onChange={setTargetDate}
                    className="h-9 w-44 text-callout md:text-callout"
                  />
                </SettingsRow>
              </SettingsSection>

              {scheduleAccount && (
                <SettingsSection
                  title="Auto-save"
                  footer={scheduleNote && <span className={cn(scheduleNote.warn && "text-destructive")}>{scheduleNote.text}</span>}
                >
                  <div>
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
                  {scheduleMode !== "off" && usable.length > 1 && (
                    <SettingsRow label="From">
                      <FieldSelect
                        value={scheduleAccount.id}
                        options={usable.map((a) => ({ value: a.id, label: `${accountLabel(a, accounts)} · ${a.currency}` }))}
                        onChange={setAccountId}
                        ariaLabel="Auto-save account"
                      />
                    </SettingsRow>
                  )}
                  {scheduleMode === "fixed" && (
                    <SettingsRow label="Amount">
                      <InputGroup className="h-9 w-44">
                        <MoneyAddon currency={accountCurrency} />
                        <InputGroupInput
                          id="new-goal-schedule-amount"
                          aria-label="Auto-save amount"
                          value={scheduleAmount}
                          {...numericInput("decimal", setScheduleAmount)}
                          placeholder="0"
                        />
                      </InputGroup>
                    </SettingsRow>
                  )}
                  {scheduleMode === "auto" && suggestedPace != null && (
                    <SettingsRow label="Amount">
                      <span className="text-footnote tabular-nums text-foreground">about {formatPrice(suggestedPace, currency)}</span>
                    </SettingsRow>
                  )}
                  {scheduleMode !== "off" && (
                    <SettingsRow label="Day">
                      <DayOfMonthField
                        id="new-goal-schedule-day"
                        ariaLabel="Auto-save day"
                        value={scheduleDay}
                        onChange={setScheduleDay}
                        className="h-9 w-44 text-callout md:text-callout"
                      />
                    </SettingsRow>
                  )}
                </SettingsSection>
              )}

              <p className="text-caption leading-relaxed text-muted-foreground">
                Nothing moves in your bank. A goal only sets part of your balance aside.
              </p>
            </div>
          </div>

          <div className="flex shrink-0 justify-end border-t border-border bg-surface/80 px-5 pt-3 pb-[calc(0.75rem+var(--safe-area-bottom))] backdrop-blur-xl md:px-8">
            <Button type="submit" size="lg" disabled={!canSave} className="pointer-coarse:h-12 pointer-coarse:w-full pointer-coarse:text-subhead">
              {busy && <Loader2 className="size-4 animate-spin" />}
              Create goal
            </Button>
          </div>
        </form>
      </DetailSheet>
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
