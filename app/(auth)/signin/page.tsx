"use client";

import { Suspense, useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { login, needsVerification, resendVerification, verifyEmail, type VerificationRequired } from "@/lib/auth-api";
import { authErrorMessage, authHref, oauthErrorMessage } from "@/lib/auth-errors";
import { EMAIL_MAX_LENGTH, isPlausibleEmail } from "@/lib/account-fields";
import { rememberLogin } from "@/lib/last-login";
import { AuthField, AuthHeading, FormError } from "@/components/auth/auth-field";
import { PasswordInput } from "@/components/auth/password-input";
import { OAuthButtons, OrDivider, enabledProviders } from "@/components/auth/oauth-buttons";
import { useInstanceStatus } from "@/lib/instance-api";
import { CodeStep } from "@/components/auth/code-step";
import { leaveForSession } from "@/lib/session-nav";

export default function SignInPage() {
  return (
    <Suspense fallback={null}>
      <SignInForm />
    </Suspense>
  );
}

function SignInForm() {
  const router = useRouter();
  const params = useSearchParams();
  const formRef = useRef<HTMLFormElement>(null);
  const [email, setEmail] = useState(params.get("email") ?? "");
  const [password, setPassword] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [formError, setFormError] = useState<string | null>(() => {
    const code = params.get("error");
    return code ? oauthErrorMessage(code) : null;
  });
  // Set when the account still has to prove its email.
  const [verifying, setVerifying] = useState<VerificationRequired | null>(null);
  const instance = useInstanceStatus();
  const providers = enabledProviders(instance?.features);

  // A fresh instance has nobody to sign in as: its owner signs up first.
  useEffect(() => {
    if (instance?.needs_owner) router.replace("/signup");
  }, [instance, router]);

  const emailValid = isPlausibleEmail(email);
  const emailError = submitted && !emailValid ? (email.trim() ? "Enter a valid email address" : "Enter your email") : null;
  const passwordError = submitted && !password ? "Enter your password" : null;

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSubmitted(true);
    setFormError(null);
    if (!emailValid || !password) {
      requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus());
      return;
    }
    setLoading(true);
    try {
      const result = await login({ email: email.trim(), password });
      rememberLogin("password");
      if (needsVerification(result)) setVerifying(result);
      else leaveForSession("/");
    } catch (err) {
      setFormError(authErrorMessage(err, "Couldn't sign you in. Try again."));
      setLoading(false);
    }
  }

  if (verifying) {
    return (
      <>
        <AuthHeading title="Check your email" description="Confirm it's you before your first sign-in." />
        <CodeStep
          email={verifying.email}
          sendFailed={!verifying.sent}
          submitLabel="Verify and sign in"
          onSubmit={async (code) => {
            await verifyEmail({ email: verifying.email, code });
            leaveForSession("/");
          }}
          onResend={() => resendVerification(verifying.email)}
          onBack={() => setVerifying(null)}
        />
      </>
    );
  }

  return (
    <>
      <AuthHeading
        title="Sign in to Relorum"
        description="New here? Ask whoever runs this Relorum for an invite link."
      />
      {formError && <div className="mb-6"><FormError>{formError}</FormError></div>}
      {providers.length > 0 && (
        <>
          <OAuthButtons flow="signin" providers={providers} />
          <OrDivider>or with email</OrDivider>
        </>
      )}
      <form ref={formRef} onSubmit={handleSubmit} method="post" noValidate className="flex flex-col gap-4">
        <AuthField label="Email" error={emailError}>
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              type="email"
              name="email"
              required
              autoFocus={!email}
              autoComplete="email"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={EMAIL_MAX_LENGTH}
              aria-describedby={describedBy}
              aria-invalid={invalid}
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                setFormError(null);
              }}
              className="h-10"
            />
          )}
        </AuthField>
        <AuthField
          label="Password"
          error={passwordError}
          action={
            <Link
              href={authHref("/forgot-password", { email })}
              className="text-footnote text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
            >
              Forgot password?
            </Link>
          }
        >
          {({ id, describedBy, invalid }) => (
            <PasswordInput
              id={id}
              name="password"
              required
              autoFocus={!!email}
              autoComplete="current-password"
              aria-describedby={describedBy}
              aria-invalid={invalid}
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                setFormError(null);
              }}
              className="h-10"
            />
          )}
        </AuthField>
        <Button type="submit" disabled={loading} className="mt-2 h-10 justify-center pointer-coarse:h-11">
          {loading && <Loader2 className="size-3.5 animate-spin" />}
          Sign in
        </Button>
      </form>
    </>
  );
}
