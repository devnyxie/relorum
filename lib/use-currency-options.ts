"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import type { SelectOption } from "@/components/ui/select";
import { listCurrencies, type CurrencyOption } from "./auth-api";

let cached: Promise<CurrencyOption[]> | null = null;

// The selectable currencies as picker options, loaded once per session.
// `keep` stays selectable even if the list doesn't offer it (a bank can set
// one), so a picker never shows a blank value. `byCode` labels each by its
// code ("PLN"), for a picker beside an amount; the name still matches.
export function useCurrencyOptions(keep?: string | null, { byCode = false }: { byCode?: boolean } = {}): SelectOption[] {
  const [currencies, setCurrencies] = useState<CurrencyOption[]>([]);

  useEffect(() => {
    cached ??= listCurrencies().catch((err) => {
      cached = null;
      throw err;
    });
    cached.then(setCurrencies).catch(() => toast.error("Couldn't load currencies"));
  }, []);

  const all = keep && !currencies.some((c) => c.code === keep) ? [...currencies, { code: keep, name: keep }] : currencies;
  return all.map((c) =>
    byCode ? { value: c.code, label: c.code, detail: c.name, keywords: [c.name] } : { value: c.code, label: c.name, detail: c.code },
  );
}
