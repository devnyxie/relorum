"use client";

import { Suspense, useEffect, useRef, useState, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { needsVerification, resendVerification, signup, verifyEmail, type VerificationRequired } from "@/lib/auth-api";
import { authErrorMessage, authHref, oauthErrorMessage } from "@/lib/auth-errors";
import { EMAIL_MAX_LENGTH, NAME_MAX_LENGTH, isPlausibleEmail } from "@/lib/account-fields";
import { isAcceptablePassword } from "@/lib/password-policy";
import { AuthField, AuthHeading, FormError } from "@/components/auth/auth-field";
import { NewPasswordFields } from "@/components/auth/new-password-fields";
import { OAuthButtons, OrDivider, enabledProviders } from "@/components/auth/oauth-buttons";
import { previewInvite, useInstanceStatus } from "@/lib/instance-api";
import { CodeStep } from "@/components/auth/code-step";
import { leaveForSession } from "@/lib/session-nav";

export default function SignUpPage() {
  return (
    <Suspense fallback={null}>
      <SignUpForm />
    </Suspense>
  );
}

const INPUT = "h-10";

// Who may sign up: the first visitor (who will own the instance), or
// someone holding an invite link.
type Admission =
  | { kind: "loading" }
  | { kind: "owner" }
  | { kind: "invited"; invitedBy: string }
  | { kind: "closed"; reason: "none" | "invalid" };

function useAdmission(invite: string): Admission {
  const instance = useInstanceStatus();
  const [preview, setPreview] = useState<{ invitedBy: string } | "invalid" | null>(null);

  useEffect(() => {
    if (!invite) return;
    let live = true;
    previewInvite(invite).then(
      (p) => live && setPreview({ invitedBy: p.invited_by }),
      () => live && setPreview("invalid"),
    );
    return () => {
      live = false;
    };
  }, [invite]);

  if (!instance) return { kind: "loading" };
  if (instance.needs_owner) return { kind: "owner" };
  if (!invite) return { kind: "closed", reason: "none" };
  if (!preview) return { kind: "loading" };
  if (preview === "invalid") return { kind: "closed", reason: "invalid" };
  return { kind: "invited", invitedBy: preview.invitedBy };
}

function SignUpForm() {
  const params = useSearchParams();
  const formRef = useRef<HTMLFormElement>(null);
  const invite = params.get("invite") ?? "";
  const admission = useAdmission(invite);
  const instance = useInstanceStatus();
  const providers = enabledProviders(instance?.features);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState(params.get("email") ?? "");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [emailTouched, setEmailTouched] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [formError, setFormError] = useState<string | null>(() => {
    const code = params.get("error");
    return code ? oauthErrorMessage(code) : null;
  });
  const [verifying, setVerifying] = useState<VerificationRequired | null>(null);

  const hasName = firstName.trim() !== "";
  const emailValid = isPlausibleEmail(email);
  const passwordOk = isAcceptablePassword(password, confirm, email);
  const nameError = submitted && !hasName ? "Enter your first name" : null;
  const emailError =
    (submitted || emailTouched) && !emailValid ? (email.trim() ? "Enter a valid email address" : "Enter your email") : null;

  const focusFirstInvalid = () =>
    requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus());

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSubmitted(true);
    setFormError(null);
    if (!hasName || !emailValid || !passwordOk) {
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
        invite: invite || undefined,
      });
      if (needsVerification(result)) setVerifying(result);
      else leaveForSession("/");
    } catch (err) {
      setFormError(authErrorMessage(err, "Couldn't create your account. Try again."));
    } finally {
      setLoading(false);
    }
  }

  if (verifying) {
    return (
      <>
        <AuthHeading title="Check your email" description="One last step: confirm the address is yours." />
        <CodeStep
          email={verifying.email}
          sendFailed={!verifying.sent}
          submitLabel="Verify and continue"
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

  if (admission.kind === "loading") return null;

  if (admission.kind === "closed") {
    return (
      <AuthHeading
        title={admission.reason === "invalid" ? "This invite link doesn't work" : "Relorum is invite-only"}
        description={
          <>
            {admission.reason === "invalid"
              ? "It has expired or was already used. Ask for a new one."
              : "Accounts on this Relorum are made from invite links. Ask whoever runs it for one."}{" "}
            <Link href={authHref("/signin", { email })} className="font-medium text-foreground underline-offset-4 hover:underline">
              Sign in
            </Link>
          </>
        }
      />
    );
  }

  const owner = admission.kind === "owner";
  return (
    <>
      <AuthHeading
        title={owner ? "Set up your Relorum" : "Create your account"}
        description={
          owner
            ? "Create the owner account. You'll run this instance and can invite others later."
            : `${admission.invitedBy} invited you to their Relorum.`
        }
      />
      {formError && <div className="mb-6"><FormError>{formError}</FormError></div>}
      <form ref={formRef} onSubmit={handleSubmit} method="post" noValidate className="flex flex-col gap-4">
        {providers.length > 0 && (
          <>
            <OAuthButtons flow="signup" invite={invite || undefined} providers={providers} />
            <OrDivider>or with email</OrDivider>
          </>
        )}
        <div className="grid grid-cols-2 gap-3">
          <AuthField label="First name" error={nameError}>
            {({ id, describedBy, invalid }) => (
              <Input
                id={id}
                name="first_name"
                required
                autoFocus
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
          {owner ? "Create owner account" : "Create account"}
        </Button>
      </form>
    </>
  );
}
