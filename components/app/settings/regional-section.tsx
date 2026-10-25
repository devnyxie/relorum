"use client";

import { useRegionalSettings, type RegionalField } from "@/components/app/regional-fields";
import { SearchableSelect } from "@/components/app/searchable-select";
import { SettingsRow, SettingsSection } from "./settings-list";

export function RegionalSection() {
  const { country, currency, timezone, dialog } = useRegionalSettings({ confirmCurrencySwitch: true });
  return (
    <SettingsSection title="Regional" description="Time zone decides where your days and months begin.">
      {dialog}
      <RegionalRow label="Country" field={country} searchPlaceholder="Search countries" />
      <RegionalRow label="Primary currency" field={currency} searchPlaceholder="Search currencies" />
      <RegionalRow label="Time zone" field={timezone} searchPlaceholder="Search cities or regions" />
    </SettingsSection>
  );
}

function RegionalRow({ label, field, searchPlaceholder }: { label: string; field: RegionalField; searchPlaceholder: string }) {
  return (
    <SettingsRow label={label} description={field.hint}>
      <SearchableSelect
        options={field.options}
        value={field.value}
        onChange={field.onChange}
        disabled={field.disabled}
        searchPlaceholder={searchPlaceholder}
        className="sm:w-56"
      />
    </SettingsRow>
  );
}
