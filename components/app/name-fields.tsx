"use client";

import { updateProfile } from "@/lib/auth-api";
import { useAuth } from "@/lib/auth-context";
import { AutosaveInput } from "./autosave-field";

// First and last name, each saved on its own as it's edited.
export function NameFields({ firstName, lastName }: { firstName: string; lastName: string }) {
  const { refresh } = useAuth();

  async function save(input: { first_name: string; last_name: string }) {
    await updateProfile(input);
    await refresh();
  }

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="flex flex-col gap-1.5 text-caption text-muted-foreground">
        First name
        <AutosaveInput
          autoComplete="given-name"
          value={firstName}
          onSave={(first) => save({ first_name: first, last_name: lastName })}
        />
      </label>
      <label className="flex flex-col gap-1.5 text-caption text-muted-foreground">
        Last name
        <AutosaveInput
          autoComplete="family-name"
          value={lastName}
          parse={(raw) => raw.trim()}
          onSave={(last) => save({ first_name: firstName, last_name: last })}
        />
      </label>
    </div>
  );
}
