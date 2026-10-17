"use client";

import { Suspense, useEffect, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Loader2, OctagonX } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { login, needsVerification, resendVerification, verifyEmail } from "@/lib/auth-api";
import { OAuthButtons } from "@/components/auth/oauth-buttons";
import { CodeStep } from "@/components/auth/code-step";

const oauthErrorMessages: Record<string, string> = {
  oauth_no_account: "No account found for that email - sign up first.",
  oauth_failed: "Sign-in failed. Please try again.",
  oauth_error: "Sign-in failed. Please try again.",
};

export default function SignInPage() {
  return (
    <Suspense fallback={null}>
      <SignInForm />
    </Suspense>
  );
}

function SignInForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  // Set when the account still has to prove its email.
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
      const result = await login({ email, password });
      if (needsVerification(result)) setVerifying(result.email);
      else router.push("/");
    } catch {
      setFormError("Invalid email or password");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-dvh items-center justify-center bg-background p-6">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle>{verifying ? "Check your email" : "Sign in"}</CardTitle>
        </CardHeader>
        <CardContent>
          {verifying ? (
            <CodeStep
              email={verifying}
              submitLabel="Verify and sign in"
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
              placeholder="Password"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                setFormError(null);
              }}
              autoComplete="current-password"
            />
            <Link
              href={email ? `/forgot-password?email=${encodeURIComponent(email)}` : "/forgot-password"}
              className="-mt-1 self-end text-caption text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
            >
              Forgot password?
            </Link>
            <Button type="submit" disabled={loading} className="mt-1 justify-center">
              {loading && <Loader2 className="size-3.5 animate-spin" />}
              Sign in
            </Button>
          </form>
          <OAuthButtons flow="signin" />
          <p className="mt-4 text-center text-footnote text-muted-foreground">
            Need an account?{" "}
            <Link href="/signup" className="text-foreground underline underline-offset-2">
              Sign up
            </Link>
          </p>
          </>
          )}
        </CardContent>
      </Card>
    </main>
  );
}
