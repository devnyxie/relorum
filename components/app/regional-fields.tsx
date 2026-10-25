"use client";

import { useMemo, useState } from "react";
import { PROFILE_COUNTRY_OPTIONS } from "@/components/app/country-options";
import type { SearchableOption } from "@/components/app/searchable-select";
import { updateCountry, updatePrimaryCurrency, updateTimezone } from "@/lib/auth-api";
import { useAuth } from "@/lib/auth-context";
import { browserTimezone, timezoneOffset, timezones } from "@/lib/regions";
import { saveWithFeedback } from "@/lib/save";
import { useConfirm } from "@/lib/use-confirm";
import { useCurrencyOptions } from "@/lib/use-currency-options";

export interface RegionalField {
  options: SearchableOption[];
  value: string | null;
  onChange: (next: string) => void;
  disabled: boolean;
  hint: string;
}

type Kind = "country" | "currency" | "timezone";

// Country, primary currency and time zone as ready-to-render fields, so
// Settings and the setup wizard lay them out differently but behave the
// same. The primary currency is what totals add up in; amounts keep their
// own, which confirmCurrencySwitch says when there are any.
export function useRegionalSettings({ confirmCurrencySwitch }: { confirmCurrencySwitch: boolean }) {
  const { user, refresh } = useAuth();
  const [saving, setSaving] = useState<Kind | null>(null);
  const { confirm, dialog } = useConfirm();

  const zoneOptions = useMemo<SearchableOption[]>(() => {
    const all = timezones();
    const zones = user?.timezone && !all.includes(user.timezone) ? [user.timezone, ...all] : all;
    return zones.map((zone) => {
      const parts = zone.split("/").map((p) => p.replace(/_/g, " "));
      return { value: zone, label: parts.at(-1)!, detail: timezoneOffset(zone), keywords: parts };
    });
  }, [user?.timezone]);

  const currentCurrency = user?.primary_currency ?? "";
  const currencyOptions = useCurrencyOptions(currentCurrency);

  async function save(kind: Kind, run: () => Promise<void>) {
    setSaving(kind);
    await saveWithFeedback(async () => {
      await run();
      await refresh();
    });
    setSaving(null);
  }

  async function changeCurrency(next: string) {
    if (!user || next === user.primary_currency) return;
    const confirmed =
      !confirmCurrencySwitch ||
      (await confirm({
        title: `Add up totals in ${next}?`,
        description:
          "Totals convert at the day's reference rate. Accounts, items and goals keep their own currency, so nothing you've entered changes and you can switch back anytime.",
        confirmLabel: `Use ${next}`,
      }));
    // The server's generic failure reads as a log line, not a message.
    if (confirmed)
      await save("currency", () =>
        updatePrimaryCurrency(next).catch((err) => {
          throw err instanceof Error && err.message === "failed to update currency"
            ? new Error("Couldn't update currency")
            : err;
        }),
      );
  }

  const country: RegionalField = {
    options: PROFILE_COUNTRY_OPTIONS,
    value: user?.country ?? null,
    onChange: (next) => next !== user?.country && save("country", () => updateCountry(next)),
    disabled: saving === "country",
    hint: "Decides which banks we show first.",
  };
  const currency: RegionalField = {
    options: currencyOptions,
    value: currentCurrency,
    onChange: changeCurrency,
    disabled: saving === "currency",
    hint: "Totals add up in it. Amounts keep their own currency.",
  };
  const timezone: RegionalField = {
    options: zoneOptions,
    value: user?.timezone ?? null,
    onChange: (zone) => zone !== user?.timezone && save("timezone", () => updateTimezone(zone)),
    disabled: saving === "timezone",
    hint:
      user?.timezone && user.timezone !== browserTimezone()
        ? `This device is on ${browserTimezone().replace(/_/g, " ")}.`
        : "Matches this device.",
  };

  return { country, currency, timezone, dialog };
}
