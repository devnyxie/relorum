"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const CODE_LENGTH = 6;
const RESEND_AFTER_S = 60;

// Six boxes over one real input, so paste and the OS's one-time-code
// autofill (iOS/macOS Mail, Android Gmail) both just work.
export function CodeInput({
  value,
  onChange,
  onComplete,
  disabled,
  invalid,
}: {
  value: string;
  onChange: (value: string) => void;
  onComplete: (code: string) => void;
  disabled?: boolean;
  invalid?: boolean;
}) {
  const [focused, setFocused] = useState(false);

  return (
    <div className="relative">
      <input
        aria-label="6-digit code"
        autoFocus
        autoComplete="one-time-code"
        inputMode="numeric"
        pattern="[0-9]*"
        maxLength={CODE_LENGTH}
        disabled={disabled}
        value={value}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onChange={(e) => {
          const next = e.target.value.replace(/\D/g, "").slice(0, CODE_LENGTH);
          onChange(next);
          if (next.length === CODE_LENGTH) onComplete(next);
        }}
        className="absolute inset-0 z-10 w-full cursor-text opacity-0"
      />
      <div className="grid grid-cols-6 gap-2" aria-hidden>
        {Array.from({ length: CODE_LENGTH }, (_, i) => {
          const active = focused && (i === value.length || (i === CODE_LENGTH - 1 && value.length === CODE_LENGTH));
          return (
            <div
              key={i}
              className={cn(
                "flex h-13 items-center justify-center rounded-lg border bg-input/30 text-title2 font-semibold tabular-nums text-foreground transition-colors",
                invalid ? "border-destructive" : active ? "border-accent" : "border-input",
              )}
            >
              {value[i] ?? ""}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// "We emailed you a code": the entry, its error, and a resend that unlocks
// after a minute, or straight away when the first send failed. `children`
// holds anything else the step needs (a new password field).
export function CodeStep({
  email,
  submitLabel,
  canSubmit = true,
  onSubmit,
  onResend,
  onBack,
  sendFailed = false,
  children,
}: {
  email: string;
  sendFailed?: boolean;
  submitLabel: string;
  canSubmit?: boolean;
  onSubmit: (code: string) => Promise<void>;
  onResend: () => Promise<void>;
  onBack: () => void;
  children?: React.ReactNode;
}) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unsent, setUnsent] = useState(sendFailed);
  const [resendIn, setResendIn] = useState(sendFailed ? 0 : RESEND_AFTER_S);
  const submitting = useRef(false);

  useEffect(() => {
    if (resendIn <= 0) return;
    const id = setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => clearTimeout(id);
  }, [resendIn]);

  async function submit(value: string) {
    if (submitting.current || value.length !== CODE_LENGTH || !canSubmit) return;
    submitting.current = true;
    setBusy(true);
    setError(null);
    try {
      await onSubmit(value);
    } catch (err) {
      setError(err instanceof Error ? err.message : "That code didn't work");
      setCode("");
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  async function resend() {
    setError(null);
    try {
      await onResend();
      setUnsent(false);
      setResendIn(RESEND_AFTER_S);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't send a new code");
    }
  }

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        submit(code);
      }}
    >
      {unsent ? (
        <p role="alert" className="text-footnote text-muted-foreground">
          <span className="text-destructive">We couldn&apos;t send the code</span> to{" "}
          <span className="text-foreground">{email}</span>. Try sending it again; if it keeps failing, ask whoever
          runs this Relorum to check its email settings.
        </p>
      ) : (
        <p className="text-footnote text-muted-foreground">
          We sent a 6-digit code to <span className="text-foreground">{email}</span>. It works for 10 minutes.
        </p>
      )}
      <CodeInput value={code} onChange={setCode} onComplete={submit} disabled={busy} invalid={!!error} />
      {children}
      {error && (
        <p role="alert" className="text-caption text-destructive">
          {error}
        </p>
      )}
      <Button type="submit" className="justify-center" disabled={busy || code.length !== CODE_LENGTH || !canSubmit}>
        {busy && <Loader2 className="size-3.5 animate-spin" />}
        {submitLabel}
      </Button>
      <div className="flex items-center justify-between text-caption text-muted-foreground">
        <button type="button" onClick={onBack} className="underline-offset-2 hover:text-foreground hover:underline">
          Use a different email
        </button>
        {resendIn > 0 ? (
          <span className="tabular-nums">Resend in {resendIn}s</span>
        ) : (
          <button type="button" onClick={resend} className="text-foreground underline-offset-2 hover:underline">
            {unsent ? "Send it again" : "Send a new code"}
          </button>
        )}
      </div>
    </form>
  );
}
