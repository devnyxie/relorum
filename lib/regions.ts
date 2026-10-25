// Countries Enable Banking covers - the ones the bank picker can list.
export const BANK_COUNTRIES = [
  "AT", "BE", "BG", "HR", "CY", "CZ", "DK", "EE", "FI", "FR", "DE", "GR", "HU", "IS", "IE", "IT",
  "LV", "LI", "LT", "LU", "MT", "NL", "NO", "PL", "PT", "RO", "SK", "SI", "ES", "SE", "GB",
] as const;

const EURO_ZONE = new Set([
  "AT", "BE", "HR", "CY", "EE", "FI", "FR", "DE", "GR", "IE", "IT", "LV", "LT", "LU", "MT", "NL", "PT", "SK", "SI", "ES",
]);

const REGION_CURRENCY: Record<string, string> = {
  US: "USD", GB: "GBP", PL: "PLN", CZ: "CZK", HU: "HUF", RO: "RON", BG: "BGN", DK: "DKK", SE: "SEK",
  NO: "NOK", IS: "ISK", CH: "CHF", RU: "RUB", UA: "UAH", TR: "TRY", KZ: "KZT", GE: "GEL", CA: "CAD",
  AU: "AUD", NZ: "NZD", JP: "JPY", CN: "CNY", IN: "INR", BR: "BRL", MX: "MXN", IL: "ILS", AE: "AED",
  ZA: "ZAR", SG: "SGD",
};

export function countryName(code: string): string {
  try {
    return new Intl.DisplayNames(undefined, { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
}

export function browserTimezone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

export function browserRegion(): string | null {
  const locale = navigator.languages?.[0] ?? navigator.language;
  try {
    return new Intl.Locale(locale).maximize().region ?? null;
  } catch {
    return null;
  }
}

// The visitor's likely currency, for a new account. The server ignores
// anything it doesn't offer and falls back to its own default.
export function guessCurrency(): string | undefined {
  const region = browserRegion();
  if (!region) return undefined;
  return EURO_ZONE.has(region) ? "EUR" : REGION_CURRENCY[region];
}

export interface SignupRegion {
  currency?: string;
  timezone: string;
  country?: string;
}

// What a new account starts with, whichever way it signs up. The server
// keeps its own default for anything it doesn't support.
export function signupRegion(): SignupRegion {
  return { currency: guessCurrency(), timezone: browserTimezone(), country: browserRegion() ?? undefined };
}

export function timezones(): string[] {
  return Intl.supportedValuesOf("timeZone");
}

export function countryFlag(code: string): string {
  return String.fromCodePoint(...[...code.toUpperCase()].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));
}

// "GMT+2" for a zone right now, so the list reads the way clocks do today.
export function timezoneOffset(zone: string): string {
  try {
    return (
      new Intl.DateTimeFormat("en-US", { timeZone: zone, timeZoneName: "shortOffset" })
        .formatToParts(new Date())
        .find((p) => p.type === "timeZoneName")?.value ?? ""
    );
  } catch {
    return "";
  }
}
