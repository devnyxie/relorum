"use client";

import { Suspense, useState, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { forgotPassword, resetPassword } from "@/lib/auth-api";
import { authErrorMessage, authHref } from "@/lib/auth-errors";
import { isAcceptablePassword } from "@/lib/password-policy";
import { EMAIL_MAX_LENGTH, isPlausibleEmail } from "@/lib/account-fields";
import { AuthField, AuthHeading } from "@/components/auth/auth-field";
import { useInstanceStatus } from "@/lib/instance-api";
import { CodeStep } from "@/components/auth/code-step";
import { NewPasswordFields } from "@/components/auth/new-password-fields";
import { leaveForSession } from "@/lib/session-nav";

export default function ForgotPasswordPage() {
  return (
    <Suspense fallback={null}>
      <ForgotPasswordForm />
    </Suspense>
  );
}

// Also how an account that only ever signed in with Google or GitHub gets
// back in if that login is gone: the code sets a first password.
function ForgotPasswordForm() {
  const instance = useInstanceStatus();
  const [email, setEmail] = useState(useSearchParams().get("email") ?? "");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [sending, setSending] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const emailValid = isPlausibleEmail(email);
  const passwordOk = isAcceptablePassword(password, confirm, sentTo ?? undefined);
  const emailError =
    error ?? (submitted && !emailValid ? (email.trim() ? "Enter a valid email address" : "Enter your email") : null);

  async function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSubmitted(true);
    setError(null);
    if (!emailValid) return;
    setSending(true);
    try {
      const to = email.trim();
      await forgotPassword(to);
      setSentTo(to);
    } catch (err) {
      setError(authErrorMessage(err, "Couldn't send a code. Try again."));
    } finally {
      setSending(false);
    }
  }

  if (sentTo) {
    return (
      <>
        <AuthHeading title="Check your email" description="Enter the code and choose a new password." />
        <CodeStep
          email={sentTo}
          submitLabel="Set password and sign in"
          canSubmit={passwordOk}
          onSubmit={async (code) => {
            await resetPassword({ email: sentTo, code, password });
            leaveForSession("/");
          }}
          onResend={() => forgotPassword(sentTo)}
          onBack={() => setSentTo(null)}
        >
          <NewPasswordFields
            label="New password"
            password={password}
            confirm={confirm}
            email={sentTo}
            onPasswordChange={setPassword}
            onConfirmChange={setConfirm}
            inputClassName="h-10"
          />
        </CodeStep>
      </>
    );
  }

  if (instance && !instance.features.mail) {
    return (
      <AuthHeading
        title="Reset your password"
        description={
          <>
            This Relorum can&apos;t send email, so its owner resets passwords from the server:{" "}
            <code className="rounded bg-muted px-1 py-0.5 text-footnote">relorum reset-password {email.trim() || "you@example.com"}</code>
          </>
        }
      />
    );
  }

  return (
    <>
      <AuthHeading title="Reset your password" description="We'll email you a code to set a new one." />
      <form onSubmit={send} noValidate className="flex flex-col gap-4">
        <AuthField label="Email" error={emailError}>
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              type="email"
              required
              autoFocus
              autoComplete="email"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={EMAIL_MAX_LENGTH}
              aria-describedby={describedBy}
              aria-invalid={invalid}
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                setError(null);
              }}
              className="h-10"
            />
          )}
        </AuthField>
        <Button type="submit" disabled={sending} className="mt-2 h-10 justify-center pointer-coarse:h-11">
          {sending && <Loader2 className="size-3.5 animate-spin" />}
          Send code
        </Button>
        <Link
          href={authHref("/signin", { email })}
          className="mt-2 text-center text-footnote text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
        >
          Back to sign in
        </Link>
      </form>
    </>
  );
}
