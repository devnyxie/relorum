"use client";

import { useState } from "react";
import { Check, Circle } from "lucide-react";
import { PASSWORD_RULES, passwordProblem } from "@/lib/password-policy";
import { cn } from "@/lib/utils";
import { AuthField } from "./auth-field";
import { PasswordInput } from "./password-input";

// The one way to choose a password: entry, repeat, live requirements. Pair
// with isAcceptablePassword to gate submitting. `showErrors` also flags an
// empty or unfinished pair, for after a submit attempt.
export function NewPasswordFields({
  password,
  confirm,
  onPasswordChange,
  onConfirmChange,
  email,
  label = "Password",
  autoFocus,
  showErrors = false,
  inputClassName,
}: {
  password: string;
  confirm: string;
  onPasswordChange: (value: string) => void;
  onConfirmChange: (value: string) => void;
  email?: string | null;
  label?: string;
  autoFocus?: boolean;
  showErrors?: boolean;
  inputClassName?: string;
}) {
  const [revealed, setRevealed] = useState(false);
  const rulesMet = PASSWORD_RULES.every((rule) => rule.test(password));
  const problem = passwordProblem(password, email ?? undefined);
  const confirmError =
    confirm !== "" && confirm !== password
      ? "The passwords don't match"
      : showErrors && rulesMet && confirm === ""
        ? "Repeat the password to confirm it"
        : null;

  return (
    <div className="flex flex-col gap-4">
      <AuthField
        label={label}
        error={problem ?? (showErrors && !rulesMet ? "Meet every requirement below" : null)}
      >
        {({ id, describedBy, invalid }) => (
          <div className="flex flex-col gap-2.5">
            <PasswordInput
              id={id}
              name="password"
              required
              autoComplete="new-password"
              aria-describedby={describedBy}
              aria-invalid={invalid}
              value={password}
              onChange={(e) => onPasswordChange(e.target.value)}
              revealed={revealed}
              onRevealedChange={setRevealed}
              autoFocus={autoFocus}
              className={inputClassName}
            />
            <ul aria-label="Password requirements" className="flex flex-wrap gap-x-4 gap-y-1 text-caption">
              {PASSWORD_RULES.map((rule) => {
                const met = rule.test(password);
                return (
                  <li
                    key={rule.id}
                    className={cn("flex items-center gap-1.5 transition-colors", met ? "text-foreground" : "text-muted-foreground")}
                  >
                    {met ? <Check className="size-3" /> : <Circle className="size-3" />}
                    {rule.label}
                    <span className="sr-only">{met ? "(met)" : "(not met)"}</span>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </AuthField>
      <AuthField label={`Repeat ${label.toLowerCase()}`} error={confirmError}>
        {({ id, describedBy, invalid }) => (
          <PasswordInput
            id={id}
            name="password_confirm"
            required
            autoComplete="new-password"
            aria-describedby={describedBy}
            aria-invalid={invalid}
            value={confirm}
            onChange={(e) => onConfirmChange(e.target.value)}
            revealed={revealed}
            showToggle={false}
            className={inputClassName}
          />
        )}
      </AuthField>
    </div>
  );
}
