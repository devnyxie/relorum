import type { SearchableOption } from "@/components/app/searchable-select";
import { BANK_COUNTRIES, countryFlag, countryName } from "@/lib/regions";

function countryOption(code: string): SearchableOption {
  return { value: code, label: countryName(code), detail: code, leading: <span aria-hidden>{countryFlag(code)}</span> };
}

// Where banks can be connected.
export const BANK_COUNTRY_OPTIONS = BANK_COUNTRIES.map(countryOption);

// What a profile can name as home - the bank countries plus the US
// (server/user/user.go AllowedCountries).
export const PROFILE_COUNTRY_OPTIONS = ["US", ...BANK_COUNTRIES].map(countryOption);
