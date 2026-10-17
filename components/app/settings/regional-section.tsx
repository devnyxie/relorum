"use client";

import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { SearchableSelect, type SearchableOption } from "@/components/app/searchable-select";
import {
  listCurrencies,
  updateCurrency,
  updateTimezone,
  type AuthUser,
  type CurrencyOption,
} from "@/lib/auth-api";
import { browserTimezone, timezoneOffset, timezones } from "@/lib/regions";
import { saveWithFeedback } from "@/lib/save";
import { useConfirm } from "@/lib/use-confirm";
import { SettingsRow, SettingsSection } from "./settings-list";

// Currency and time zone. The bank's currency wins once a bank is
// connected (lockedCurrency); until then a change only relabels amounts - it
// never converts them.
export function RegionalSection({
  user,
  lockedCurrency,
  refresh,
}: {
  user: AuthUser | null;
  lockedCurrency: string | null;
  refresh: () => Promise<void>;
}) {
  const [currencies, setCurrencies] = useState<CurrencyOption[]>([]);
  const [saving, setSaving] = useState<"currency" | "timezone" | null>(null);
  const { confirm, dialog } = useConfirm();

  useEffect(() => {
    listCurrencies()
      .then(setCurrencies)
      .catch(() => toast.error("Couldn't load currencies"));
  }, []);

  const zoneOptions = useMemo<SearchableOption[]>(() => {
    const all = timezones();
    const zones = user?.timezone && !all.includes(user.timezone) ? [user.timezone, ...all] : all;
    return zones.map((zone) => {
      const parts = zone.split("/").map((p) => p.replace(/_/g, " "));
      return {
        value: zone,
        label: parts.at(-1)!,
        detail: timezoneOffset(zone),
        keywords: parts,
      };
    });
  }, [user?.timezone]);

  // A bank can fix a currency the list doesn't offer; keep it selectable so
  // the control never shows a blank value.
  const currentCurrency = lockedCurrency ?? user?.currency ?? "";
  const currencyOptions: SearchableOption[] = (
    currencies.some((c) => c.code === currentCurrency)
      ? currencies
      : [...currencies, ...(currentCurrency ? [{ code: currentCurrency, name: currentCurrency }] : [])]
  ).map((c) => ({ value: c.code, label: c.name, detail: c.code }));

  async function save(kind: "currency" | "timezone", run: () => Promise<void>) {
    setSaving(kind);
    await saveWithFeedback(async () => {
      await run();
      await refresh();
    });
    setSaving(null);
  }

  async function handleCurrencyChange(next: string) {
    if (!user || next === user.currency) return;
    const confirmed = await confirm({
      title: `Switch to ${next}?`,
      description: `Your amounts are not converted - 100 ${user.currency} becomes 100 ${next}. Currency conversion is on our roadmap.`,
      confirmLabel: `Switch to ${next}`,
    });
    // The server's generic failure reads as a log line, not a message.
    if (confirmed)
      await save("currency", () =>
        updateCurrency(next).catch((err) => {
          throw err instanceof Error && err.message === "failed to update currency"
            ? new Error("Couldn't update currency")
            : err;
        }),
      );
  }

  return (
    <SettingsSection title="Regional" description="Time zone decides where your days and months begin.">
      {dialog}
      <SettingsRow
        label="Currency"
        description={
          lockedCurrency
            ? `Set by your connected bank (${lockedCurrency}).`
            : "Switching relabels your amounts; it doesn't convert them."
        }
      >
        <SearchableSelect
          options={currencyOptions}
          value={currentCurrency}
          onChange={handleCurrencyChange}
          disabled={saving === "currency" || !!lockedCurrency}
          searchPlaceholder="Search currencies"
          className="sm:w-56"
        />
      </SettingsRow>
      <SettingsRow
        label="Time zone"
        description={
          user?.timezone && user.timezone !== browserTimezone()
            ? `This device is on ${browserTimezone().replace(/_/g, " ")}.`
            : "Matches this device."
        }
      >
        <SearchableSelect
          options={zoneOptions}
          value={user?.timezone ?? null}
          onChange={(zone) => save("timezone", () => updateTimezone(zone))}
          disabled={saving === "timezone"}
          searchPlaceholder="Search cities or regions"
          className="sm:w-56"
        />
      </SettingsRow>
    </SettingsSection>
  );
}
