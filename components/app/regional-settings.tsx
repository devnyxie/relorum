"use client";

import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { SearchableSelect, type SearchableOption } from "@/components/app/searchable-select";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  listCurrencies,
  updateCurrency,
  updateTimezone,
  type AuthUser,
  type CurrencyOption,
} from "@/lib/auth-api";
import { browserTimezone, timezoneOffset, timezones } from "@/lib/regions";
import { useConfirm } from "@/lib/use-confirm";

// Currency and time zone. The bank's currency wins once a bank is
// connected (lockedCurrency); until then a change only relabels amounts - it
// never converts them.
export function RegionalSettings({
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

  async function save(kind: "currency" | "timezone", run: () => Promise<void>, failure: string) {
    setSaving(kind);
    try {
      await run();
      await refresh();
    } catch (err) {
      toast.error(err instanceof Error && err.message !== "failed to update currency" ? err.message : failure);
    } finally {
      setSaving(null);
    }
  }

  async function handleCurrencyChange(next: string) {
    if (!user || next === user.currency) return;
    const confirmed = await confirm({
      title: `Switch to ${next}?`,
      description: `Your amounts are not converted - 100 ${user.currency} becomes 100 ${next}. Currency conversion is on our roadmap.`,
      confirmLabel: `Switch to ${next}`,
    });
    if (confirmed) await save("currency", () => updateCurrency(next), "Couldn't update currency");
  }

  return (
    <Card>
      {dialog}
      <CardHeader>
        <CardTitle>Regional</CardTitle>
        <CardDescription>
          Currency is what prices and totals are shown in. Time zone decides where your days and months begin.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4 sm:grid-cols-2">
        <Field>
          <FieldLabel htmlFor="settings-currency">Currency</FieldLabel>
          <SearchableSelect
            id="settings-currency"
            options={currencyOptions}
            value={currentCurrency}
            onChange={handleCurrencyChange}
            disabled={saving === "currency" || !!lockedCurrency}
            searchPlaceholder="Search currencies"
          />
          <FieldDescription>
            {lockedCurrency
              ? `Set by your connected bank (${lockedCurrency}).`
              : "Switching relabels your amounts; it doesn't convert them."}
          </FieldDescription>
        </Field>
        <Field>
          <FieldLabel htmlFor="settings-timezone">Time zone</FieldLabel>
          <SearchableSelect
            id="settings-timezone"
            options={zoneOptions}
            value={user?.timezone ?? null}
            onChange={(zone) => save("timezone", () => updateTimezone(zone), "Couldn't update time zone")}
            disabled={saving === "timezone"}
            searchPlaceholder="Search cities or regions"
          />
          <FieldDescription>
            {user?.timezone && user.timezone !== browserTimezone()
              ? `This device is on ${browserTimezone().replace(/_/g, " ")}.`
              : "Matches this device."}
          </FieldDescription>
        </Field>
      </CardContent>
    </Card>
  );
}
