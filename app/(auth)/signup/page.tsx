"use client";

import { Suspense, useRef, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { needsVerification, resendVerification, signup, verifyEmail } from "@/lib/auth-api";
import { authErrorMessage, authHref, oauthErrorMessage } from "@/lib/auth-errors";
import { EMAIL_MAX_LENGTH, NAME_MAX_LENGTH, isPlausibleEmail } from "@/lib/account-fields";
import { PASSWORD_RULES, isAcceptablePassword } from "@/lib/password-policy";
import { AuthField, AuthHeading, FormError } from "@/components/auth/auth-field";
import { NewPasswordFields } from "@/components/auth/new-password-fields";
import { OAuthButtons, OrDivider } from "@/components/auth/oauth-buttons";
import { CodeStep } from "@/components/auth/code-step";

export default function SignUpPage() {
  return (
    <Suspense fallback={null}>
      <SignUpForm />
    </Suspense>
  );
}

const INPUT = "h-10";

function SignUpForm() {
  const router = useRouter();
  const params = useSearchParams();
  const formRef = useRef<HTMLFormElement>(null);
  const inviteRef = useRef<HTMLInputElement>(null);
  const [inviteCode, setInviteCode] = useState(params.get("invite") ?? "");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState(params.get("email") ?? "");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [emailTouched, setEmailTouched] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [inviteRequested, setInviteRequested] = useState(false);
  const [inviteRejected, setInviteRejected] = useState(params.get("error") === "oauth_invite_required");
  const [loading, setLoading] = useState(false);
  const [formError, setFormError] = useState<string | null>(() => {
    const code = params.get("error");
    return code && code !== "oauth_invite_required" ? oauthErrorMessage(code) : null;
  });
  const [verifying, setVerifying] = useState<string | null>(null);

  const hasInvite = inviteCode.trim() !== "";
  const hasName = firstName.trim() !== "";
  const emailValid = isPlausibleEmail(email);
  const passwordOk = isAcceptablePassword(password, confirm, email);
  const inviteError = inviteRejected
    ? "That invite code isn't valid."
    : (submitted || inviteRequested) && !hasInvite
      ? "Enter your invite code"
      : null;
  const nameError = submitted && !hasName ? "Enter your first name" : null;
  const emailError =
    (submitted || emailTouched) && !emailValid ? (email.trim() ? "Enter a valid email address" : "Enter your email") : null;

  const focusFirstInvalid = () =>
    requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus());

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSubmitted(true);
    setFormError(null);
    if (!hasInvite || !hasName || !emailValid || !passwordOk) {
      focusFirstInvalid();
      return;
    }
    setLoading(true);
    try {
      const result = await signup({
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        email: email.trim(),
        password,
        inviteCode: inviteCode.trim(),
      });
      if (needsVerification(result)) setVerifying(result.email);
      else router.push("/");
    } catch (err) {
      const message = authErrorMessage(err, "Couldn't create your account. Try again.");
      if (err instanceof Error && err.message === "invalid invite code") {
        setInviteRejected(true);
        focusFirstInvalid();
      } else {
        setFormError(message);
      }
    } finally {
      setLoading(false);
    }
  }

  if (verifying) {
    return (
      <>
        <AuthHeading title="Check your email" description="One last step: confirm the address is yours." />
        <CodeStep
          email={verifying}
          submitLabel="Verify and continue"
          onSubmit={async (code) => {
            await verifyEmail({ email: verifying, code });
            router.push("/");
          }}
          onResend={() => resendVerification(verifying)}
          onBack={() => setVerifying(null)}
        />
      </>
    );
  }

  return (
    <>
      <AuthHeading
        title="Create your account"
        description={
          <>
            Already have one?{" "}
            <Link href={authHref("/signin", { email })} className="font-medium text-foreground underline-offset-4 hover:underline">
              Sign in
            </Link>
          </>
        }
      />
      {formError && <div className="mb-6"><FormError>{formError}</FormError></div>}
      <form ref={formRef} onSubmit={handleSubmit} method="post" noValidate className="flex flex-col gap-4">
        <AuthField label="Invite code" error={inviteError} hint="Relorum is invite-only while in early access.">
          {({ id, describedBy, invalid }) => (
            <Input
              ref={inviteRef}
              id={id}
              name="invite_code"
              required
              autoFocus={!hasInvite}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              aria-describedby={describedBy}
              aria-invalid={invalid}
              value={inviteCode}
              onChange={(e) => {
                setInviteCode(e.target.value);
                setInviteRejected(false);
                setFormError(null);
              }}
              className={INPUT}
            />
          )}
        </AuthField>
        <OAuthButtons
          flow="signup"
          inviteCode={inviteCode}
          canStart={() => {
            setInviteRequested(true);
            if (hasInvite) return true;
            inviteRef.current?.focus();
            return false;
          }}
        />
        <OrDivider>or with email</OrDivider>
        <div className="grid grid-cols-2 gap-3">
          <AuthField label="First name" error={nameError}>
            {({ id, describedBy, invalid }) => (
              <Input
                id={id}
                name="first_name"
                required
                autoFocus={hasInvite}
                autoComplete="given-name"
                maxLength={NAME_MAX_LENGTH}
                aria-describedby={describedBy}
                aria-invalid={invalid}
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                className={INPUT}
              />
            )}
          </AuthField>
          <AuthField label="Last name">
            {({ id }) => (
              <Input
                id={id}
                name="last_name"
                autoComplete="family-name"
                maxLength={NAME_MAX_LENGTH}
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                className={INPUT}
              />
            )}
          </AuthField>
        </div>
        <AuthField label="Email" error={emailError}>
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              type="email"
              name="email"
              required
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
              onBlur={() => setEmailTouched(email.trim() !== "")}
              className={INPUT}
            />
          )}
        </AuthField>
        <NewPasswordFields
          password={password}
          confirm={confirm}
          email={email}
          onPasswordChange={(value) => {
            setPassword(value);
            setFormError(null);
          }}
          onConfirmChange={setConfirm}
          showErrors={submitted}
          inputClassName={INPUT}
        />
        <Button type="submit" disabled={loading} className="mt-2 h-10 justify-center pointer-coarse:h-11">
          {loading && <Loader2 className="size-3.5 animate-spin" />}
          Create account
        </Button>
        <p className="text-caption text-pretty text-muted-foreground">
          By creating an account you agree to the{" "}
          <Link href="/legal/terms" className="underline underline-offset-2 hover:text-foreground">
            Terms
          </Link>{" "}
          and{" "}
          <Link href="/legal/privacy" className="underline underline-offset-2 hover:text-foreground">
            Privacy Policy
          </Link>
          .
        </p>
      </form>
    </>
  );
}
