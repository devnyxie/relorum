"use client";

import { NameFields } from "@/components/app/name-fields";
import { useRegionalSettings, type RegionalField } from "@/components/app/regional-fields";
import { SearchableSelect } from "@/components/app/searchable-select";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { useAuth } from "@/lib/auth-context";
import { StepHeader, StepCard } from "./step-parts";

export function ProfileStep() {
  const { user } = useAuth();
  // Nothing to relabel yet on a new account, so no "amounts aren't
  // converted" warning.
  const { country, currency, timezone, dialog } = useRegionalSettings({ confirmCurrencySwitch: false });
  if (!user) return null;

  return (
    <>
      {dialog}
      <StepHeader
        title={user.first_name ? `Welcome, ${user.first_name}` : "Welcome to Relorum"}
        description="A few details so amounts, days and months look right. Everything saves as you go."
      />
      <StepCard>
        <NameFields firstName={user.first_name} lastName={user.last_name} />
      </StepCard>
      <StepCard>
        <RegionalSelect id="setup-country" label="Country" field={country} searchPlaceholder="Search countries" />
        <RegionalSelect id="setup-currency" label="Primary currency" field={currency} searchPlaceholder="Search currencies" />
        <RegionalSelect
          id="setup-timezone"
          label="Time zone"
          field={timezone}
          searchPlaceholder="Search cities or regions"
        />
      </StepCard>
    </>
  );
}

function RegionalSelect({
  id,
  label,
  field,
  searchPlaceholder,
}: {
  id: string;
  label: string;
  field: RegionalField;
  searchPlaceholder: string;
}) {
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <SearchableSelect
        id={id}
        options={field.options}
        value={field.value}
        onChange={field.onChange}
        disabled={field.disabled}
        searchPlaceholder={searchPlaceholder}
      />
      <FieldDescription>{field.hint}</FieldDescription>
    </Field>
  );
}
