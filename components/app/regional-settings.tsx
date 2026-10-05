"use client";

import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  listCurrencies,
  updateCountry,
  updateCurrency,
  updateTimezone,
  type AuthUser,
  type CurrencyOption,
} from "@/lib/auth-api";
import { browserTimezone, COUNTRIES, countryName, timezones } from "@/lib/regions";
import { useConfirm } from "@/lib/use-confirm";

// Currency, country and time zone. The bank's currency wins once a bank is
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
  const [saving, setSaving] = useState<"currency" | "country" | "timezone" | null>(null);
  const { confirm, dialog } = useConfirm();

  useEffect(() => {
    listCurrencies()
      .then(setCurrencies)
      .catch(() => toast.error("Couldn't load currencies"));
  }, []);

  const zones = useMemo(() => {
    const all = timezones();
    return user?.timezone && !all.includes(user.timezone) ? [user.timezone, ...all] : all;
  }, [user?.timezone]);

  // A bank can fix a currency the list doesn't offer; keep it selectable so
  // the control never shows a blank value.
  const currentCurrency = lockedCurrency ?? user?.currency ?? "";
  const options = currencies.some((c) => c.code === currentCurrency)
    ? currencies
    : [...currencies, ...(currentCurrency ? [{ code: currentCurrency, name: currentCurrency }] : [])];

  async function save(kind: "currency" | "country" | "timezone", run: () => Promise<void>, failure: string) {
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
          <NativeSelect
            id="settings-currency"
            className="w-full"
            value={currentCurrency}
            onChange={(e) => handleCurrencyChange(e.target.value)}
            disabled={saving === "currency" || !!lockedCurrency}
          >
            {options.map((c) => (
              <NativeSelectOption key={c.code} value={c.code}>
                {c.name} ({c.code})
              </NativeSelectOption>
            ))}
          </NativeSelect>
          <FieldDescription>
            {lockedCurrency
              ? `Set by your connected bank (${lockedCurrency}).`
              : "Switching relabels your amounts; it doesn't convert them."}
          </FieldDescription>
        </Field>
        <Field>
          <FieldLabel htmlFor="settings-timezone">Time zone</FieldLabel>
          <NativeSelect
            id="settings-timezone"
            className="w-full"
            value={user?.timezone ?? ""}
            onChange={(e) => save("timezone", () => updateTimezone(e.target.value), "Couldn't update time zone")}
            disabled={saving === "timezone"}
          >
            {zones.map((z) => (
              <NativeSelectOption key={z} value={z}>
                {z.replace(/_/g, " ")}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          <FieldDescription>
            {user?.timezone && user.timezone !== browserTimezone()
              ? `This device is on ${browserTimezone().replace(/_/g, " ")}.`
              : "Matches this device."}
          </FieldDescription>
        </Field>
        <Field>
          <FieldLabel htmlFor="settings-country">Country</FieldLabel>
          <NativeSelect
            id="settings-country"
            className="w-full"
            value={user?.country ?? ""}
            onChange={(e) => save("country", () => updateCountry(e.target.value), "Couldn't update country")}
            disabled={saving === "country"}
          >
            {COUNTRIES.map((code) => (
              <NativeSelectOption key={code} value={code}>
                {countryName(code)}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          <FieldDescription>Which banks we list first when you connect one.</FieldDescription>
        </Field>
      </CardContent>
    </Card>
  );
}
