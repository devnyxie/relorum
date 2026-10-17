"use client";

import { browserTimezone, guessCurrency } from "@/lib/regions";
import { Suspense, useEffect, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Loader2, OctagonX } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { needsVerification, resendVerification, signup, verifyEmail } from "@/lib/auth-api";
import { OAuthButtons } from "@/components/auth/oauth-buttons";
import { CodeStep } from "@/components/auth/code-step";

const oauthErrorMessages: Record<string, string> = {
  oauth_invite_required: "Enter your invite code below, then try again.",
  oauth_no_account: "No account found for that email - sign up first.",
  oauth_failed: "Sign-in failed. Please try again.",
  oauth_error: "Sign-in failed. Please try again.",
};

export default function SignUpPage() {
  return (
    <Suspense fallback={null}>
      <SignUpForm />
    </Suspense>
  );
}

function SignUpForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [verifying, setVerifying] = useState<string | null>(null);

  useEffect(() => {
    const error = searchParams.get("error");
    if (error) setFormError(oauthErrorMessages[error] ?? "Sign-in failed. Please try again.");
  }, [searchParams]);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoading(true);
    setFormError(null);
    try {
      const result = await signup({
        firstName,
        lastName,
        email,
        password,
        inviteCode,
        currency: guessCurrency(),
        timezone: browserTimezone(),
      });
      if (needsVerification(result)) setVerifying(result.email);
      else router.push("/");
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Sign up failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-dvh items-center justify-center bg-background p-6">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle>{verifying ? "Check your email" : "Sign up"}</CardTitle>
        </CardHeader>
        <CardContent>
          {verifying ? (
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
          ) : (
          <>
          {formError && (
            <Alert variant="destructive" className="mb-3">
              <OctagonX />
              <AlertDescription>{formError}</AlertDescription>
            </Alert>
          )}
          <form onSubmit={handleSubmit} method="post" className="flex flex-col gap-3">
            <div className="flex gap-3">
              <Input
                type="text"
                name="first_name"
                required
                placeholder="First name"
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                autoComplete="given-name"
              />
              <Input
                type="text"
                name="last_name"
                placeholder="Last name"
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                autoComplete="family-name"
              />
            </div>
            <Input
              type="email"
              name="email"
              required
              placeholder="Email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                setFormError(null);
              }}
              autoComplete="email"
            />
            <Input
              type="password"
              name="password"
              required
              minLength={8}
              placeholder="Password (min. 8 characters)"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                setFormError(null);
              }}
              autoComplete="new-password"
            />
            <Input
              type="text"
              name="invite_code"
              required
              placeholder="Invite code"
              value={inviteCode}
              onChange={(e) => {
                setInviteCode(e.target.value);
                setFormError(null);
              }}
            />
            <Button type="submit" disabled={loading} className="mt-1 justify-center">
              {loading && <Loader2 className="size-3.5 animate-spin" />}
              Sign up
            </Button>
          </form>
          <OAuthButtons flow="signup" inviteCode={inviteCode} />
          <p className="mt-4 text-center text-footnote text-muted-foreground">
            Already have an account?{" "}
            <Link href="/signin" className="text-foreground underline underline-offset-2">
              Sign in
            </Link>
          </p>
          <p className="mt-2 text-center text-caption text-muted-foreground">
            By signing up, you agree to our{" "}
            <Link href="/legal/terms" className="underline underline-offset-2 hover:text-foreground">
              Terms
            </Link>{" "}
            and{" "}
            <Link href="/legal/privacy" className="underline underline-offset-2 hover:text-foreground">
              Privacy Policy
            </Link>
            .
          </p>
          </>
          )}
        </CardContent>
      </Card>
    </main>
  );
}
