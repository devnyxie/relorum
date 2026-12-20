"use client";

import { useRef, useState } from "react";
import { ChevronDown, Loader2 } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupInput } from "@/components/ui/input-group";
import { Select } from "@/components/ui/select";
import { accountLabel, type Account } from "@/lib/accounts-api";
import { useAppState } from "@/lib/app-state";
import { formatPrice, toISO } from "@/lib/domain";
import { numericInput } from "@/lib/numeric-input";
import { SaveCancelled, saveWithFeedback } from "@/lib/save";
import { useConfirm } from "@/lib/use-confirm";
import { cn } from "@/lib/utils";
import {
  currentPrice,
  SAVE_BY_YEARS_AHEAD,
  wishFields,
  type AccountAmount,
  type NeedsConfirmation,
  type ScheduleInput,
  type Wish,
  type WishContribution,
} from "@/lib/wishes-api";
import { AutosaveSelect, AutosaveText } from "../autosave-field";
import { DateField } from "../date-field";
import { DayOfMonthField } from "../day-of-month-field";
import { MoneyAddon } from "../money-addon";
import { SettingsRow, SettingsSection } from "../settings/settings-list";
import { describeOverdrawn, freeFor, WishHoldingsSection } from "./wish-holdings";

// The account money starts on: one in the wish's currency with the most
// free, else the one last used, else the first.
function defaultAccount(wish: Wish, accounts: Account[]): Account | undefined {
  const usable = accounts.filter((a) => !a.excluded);
  const same = usable.filter((a) => a.currency === wish.currency).sort((a, b) => freeFor(b) - freeFor(a));
  const lastUsed = wish.contributions.at(-1)?.accountId;
  return same[0] ?? usable.find((a) => a.id === lastUsed) ?? usable[0];
}

// Today's rate from the wish's currency to the account's, through the
// primary one; null when either is unrated.
function wishToAccountRate(wish: Wish, account: Account): number | null {
  if (account.currency === wish.currency) return 1;
  return wish.primaryRate != null && account.primaryRate ? wish.primaryRate / account.primaryRate : null;
}

// Asks before setting aside more than an account has free, then retries
// with force. False when the user backed out.
function useSetAside() {
  const { accounts } = useAppState();
  const { confirm, dialog } = useConfirm();
  async function setAside(attempt: (force: boolean) => Promise<Wish | NeedsConfirmation>, confirmLabel: string) {
    const result = await attempt(false);
    if (!("needsConfirmation" in result)) return true;
    const proceed = await confirm({ title: "Set aside more than is free?", description: describeOverdrawn(result, accounts), confirmLabel });
    if (proceed) await attempt(true);
    return proceed;
  }
  return { setAside, dialog };
}

// Setting money aside, where it's held, auto-save and the save-by date.
// This app only reads the bank: setting aside moves no money, it keeps it
// out of what Flexible calls free.
export function WishSaving({ wish, holdingsRef, editingHoldings, onEditingHoldingsChange }: {
  wish: Wish;
  holdingsRef: React.RefObject<HTMLDivElement | null>;
  editingHoldings: boolean;
  onEditingHoldingsChange: (editing: boolean) => void;
}) {
  const { accounts, contributeWish, setWishHoldings } = useAppState();
  const { setAside, dialog } = useSetAside();
  const [busy, setBusy] = useState(false);
  const open = !wish.outcome;

  async function deposit(input: AccountAmount) {
    setBusy(true);
    try {
      await setAside((force) => contributeWish(wish.id, input, force), "Set aside anyway");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't set it aside");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {dialog}
      {open && <DepositField wish={wish} accounts={accounts} busy={busy} onDeposit={deposit} />}
      {wish.holdings.length > 0 && (
        <div ref={holdingsRef}>
          <WishHoldingsSection
            wish={wish}
            accounts={accounts}
            editing={editingHoldings}
            onEditingChange={onEditingHoldingsChange}
            onSave={(holdings, force) => setWishHoldings(wish.id, holdings, force)}
          />
        </div>
      )}
      {open && <AutoSave wish={wish} />}
      {wish.contributions.length > 0 && <SavingHistory contributions={wish.contributions} accounts={accounts} />}
    </>
  );
}

// With one account behind it, a new total is unambiguous: it's what that
// account holds, converted from the wish's currency at today's rate.
export function useSetTotal(wish: Wish) {
  const { setWishHoldings } = useAppState();
  const { setAside, dialog } = useSetAside();
  async function setTotal(total: number) {
    const holdings = [{ accountId: wish.holdings[0].accountId, wishAmount: total }];
    const done = await setAside((force) => setWishHoldings(wish.id, holdings, force), "Save anyway");
    if (!done) throw new SaveCancelled();
  }
  return { setTotal, dialog };
}

// The one-tap deposit: a plain visible field, in the wish's currency; what
// that is on the chosen account shows underneath, since that's what the
// account sets aside.
function DepositField({
  wish,
  accounts,
  busy,
  onDeposit,
}: {
  wish: Wish;
  accounts: Account[];
  busy: boolean;
  onDeposit: (input: AccountAmount) => void;
}) {
  const [amount, setAmount] = useState("");
  const [accountId, setAccountId] = useState<string | null>(null);
  const account = accounts.find((a) => a.id === accountId) ?? defaultAccount(wish, accounts);
  const parsed = parseFloat(amount);
  const valid = account != null && !Number.isNaN(parsed) && parsed > 0;
  const suggested = wish.suggestedMonthlyPace ? parseFloat(wish.suggestedMonthlyPace) : null;
  const usable = accounts.filter((a) => !a.excluded);

  if (!account) {
    return (
      <p className="text-footnote text-muted-foreground">
        Money for a wish is set aside on one of your accounts. Connect a bank or add an account in Settings to start saving.
      </p>
    );
  }

  const rate = wishToAccountRate(wish, account);
  const onAccount = valid && rate != null ? parsed * rate : null;
  const free = freeFor(account);
  // Only worth saying once the amount gets close to what the account has.
  const nearFree = onAccount != null && onAccount > free * 0.8;

  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (!valid) return;
        onDeposit({ accountId: account.id, wishAmount: parsed });
        setAmount("");
      }}
    >
      <div className="flex gap-2">
        <InputGroup className="h-11 min-w-0 flex-1 rounded-xl">
          <MoneyAddon currency={wish.currency} />
          <InputGroupInput aria-label="Amount to set aside" value={amount} {...numericInput("decimal", setAmount)} placeholder="Set aside" />
        </InputGroup>
        <Button type="submit" size="action" className="px-5" disabled={busy || !valid}>
          {busy && <Loader2 className="size-3.5 animate-spin" />}
          Save
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-caption text-muted-foreground">
        {onAccount != null && account.currency !== wish.currency && (
          <span className="tabular-nums">≈ {formatPrice(onAccount, account.currency)}</span>
        )}
        <span>on</span>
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
            Use suggested {formatPrice(suggested, wish.currency)}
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

function AutoSave({ wish }: { wish: Wish }) {
  const { accounts, updateWish, setWishSchedule, pauseWishSchedule } = useAppState();
  const { confirm, dialog } = useConfirm();
  const scheduleOn = wish.schedule?.active === true;
  const account = accounts.find((a) => a.id === wish.schedule?.accountId) ?? defaultAccount(wish, accounts);
  const priced = currentPrice(wish) != null;
  if (!account) return null;
  const scheduleCurrency = account.currency;
  const usable = accounts.filter((a) => !a.excluded);

  function saveSchedule(overrides: Partial<ScheduleInput>) {
    const mode = overrides.mode ?? wish.schedule!.mode;
    return setWishSchedule(wish.id, {
      accountId: overrides.accountId ?? account!.id,
      mode,
      amount: mode === "fixed" ? (overrides.amount ?? parseFloat(wish.schedule?.amount ?? "1")) : undefined,
      dayOfMonth: overrides.dayOfMonth ?? wish.schedule?.dayOfMonth ?? 1,
      active: true,
    });
  }

  function setMode(value: string): Promise<unknown> {
    if (value === "off") return pauseWishSchedule(wish.id);
    if (value === "auto") return saveSchedule({ mode: "auto" });
    // A fresh fixed amount starts at the suggested pace when the account is in the wish's currency.
    const amount =
      wish.schedule?.mode === "fixed" ? wish.schedule.amount : scheduleCurrency === wish.currency ? wish.suggestedMonthlyPace : undefined;
    return saveSchedule({ mode: "fixed", amount: amount ? parseFloat(amount) : 1 });
  }

  // Automatic auto-save works its amount out from the date, so removing it
  // settles it server-side: fixed at what it was about to save, or off.
  async function saveTargetDate(targetDate: string) {
    if (targetDate === "" && scheduleOn && wish.schedule!.mode === "auto") {
      const amount = wish.schedule!.amount;
      const ok = await confirm({
        title: "Remove the date?",
        description: amount
          ? `Automatic auto-save works out each month's amount from this date. Without it, auto-save keeps going at ${formatPrice(parseFloat(amount), scheduleCurrency)} a month as a fixed amount, which you can change any time.`
          : "Automatic auto-save works out each month's amount from this date. Without it, auto-save turns off.",
        confirmLabel: "Remove date",
      });
      if (!ok) throw new SaveCancelled();
    }
    await updateWish(wish.id, { ...wishFields(wish), targetDate: targetDate || undefined });
  }

  const autoAvailable = (priced && wish.targetDate) || (scheduleOn && wish.schedule!.mode === "auto");

  return (
    <SettingsSection
      title="Saving"
      footer={
        scheduleOn &&
        (wish.schedule!.mode === "auto"
          ? "Adjusts by itself as you save or the date gets closer. Changes apply from the next auto-save date."
          : "Changes apply from the next auto-save date.")
      }
    >
      {dialog}
      <SettingsRow label="Save by" description={priced ? undefined : "Add a price first."}>
        <DateField
          value={wish.targetDate ?? ""}
          min={toISO(new Date())}
          yearsAhead={SAVE_BY_YEARS_AHEAD}
          placeholder={priced ? "No date" : "—"}
          disabled={!priced}
          clearable
          onChange={(targetDate) => saveWithFeedback(() => saveTargetDate(targetDate))}
          ariaLabel="Save by"
          className="w-44"
        />
      </SettingsRow>
      <SettingsRow label="Auto-save">
        <AutosaveSelect
          value={scheduleOn ? wish.schedule!.mode : "off"}
          options={[
            { value: "off", label: "Off" },
            { value: "fixed", label: "Fixed" },
            ...(autoAvailable ? [{ value: "auto", label: "Automatic" }] : []),
          ]}
          onSave={setMode}
          ariaLabel="Auto-save"
          className="w-44"
        />
      </SettingsRow>
      {scheduleOn && usable.length > 1 && (
        <SettingsRow label="On">
          <AutosaveSelect
            value={account.id}
            options={usable.map((a) => ({ value: a.id, label: `${accountLabel(a, accounts)} · ${a.currency}` }))}
            onSave={(accountId) => saveSchedule({ accountId })}
            ariaLabel="Auto-save account"
            className="w-44"
          />
        </SettingsRow>
      )}
      {scheduleOn && wish.schedule!.mode === "fixed" && (
        <SettingsRow label="Amount">
          <AutosaveText
            value={wish.schedule!.amount ?? ""}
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
      {scheduleOn && wish.schedule!.mode === "auto" && (
        <SettingsRow label="Amount">
          <span className="text-footnote tabular-nums text-foreground">
            {wish.schedule!.amount ? formatPrice(parseFloat(wish.schedule!.amount), scheduleCurrency) : "Nothing needed"}
          </span>
        </SettingsRow>
      )}
      {scheduleOn && (
        <SettingsRow label="Day">
          <DayOfMonthField
            value={wish.schedule!.dayOfMonth}
            onChange={(day) => saveWithFeedback(() => saveSchedule({ dayOfMonth: day }))}
            ariaLabel="Auto-save day"
            className="w-44"
          />
        </SettingsRow>
      )}
    </SettingsSection>
  );
}

type HistoryMonth = {
  key: string;
  label: string;
  entries: WishContribution[];
  // Net per currency: a month can hold money from accounts in several.
  totals: Map<string, number>;
  corrections: Map<string, number>;
};

function add(map: Map<string, number>, currency: string, amount: number) {
  map.set(currency, (map.get(currency) ?? 0) + amount);
}

// Grouped by month, newest first. Corrections (edited amounts) are
// bookkeeping, not money anyone saved, so each month folds them into one
// net line per currency instead of listing every edit.
function groupHistory(contributions: WishContribution[], currencyOf: (accountId: string) => string): HistoryMonth[] {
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

function SavingHistory({ contributions, accounts }: { contributions: WishContribution[]; accounts: Account[] }) {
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
    <SettingsSection title="Set aside">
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
                          {shortDate(c.occurredAt)} · {c.source === "scheduled" ? "Auto-saved" : "Set aside"}
                          {showAccounts && account && ` · ${accountLabel(account, accounts)}`}
                        </span>
                        <span className="shrink-0 text-foreground">{signed(parseFloat(c.amount), currencyOf(c.accountId))}</span>
                      </li>
                    );
                  })}
                  {[...m.corrections]
                    .filter(([, v]) => Math.abs(v) >= 0.005)
                    .map(([cur, v]) => (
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

// Scrolls the holdings editor into view once it opens.
export function useHoldingsEditor() {
  const [editing, setEditing] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  function open() {
    setEditing(true);
    requestAnimationFrame(() => ref.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }));
  }
  return { editing, setEditing, ref, open };
}
