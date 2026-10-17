"use client";

import { Suspense, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { forgotPassword, resetPassword } from "@/lib/auth-api";
import { CodeStep } from "@/components/auth/code-step";

const MIN_PASSWORD = 8;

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
  const router = useRouter();
  const [email, setEmail] = useState(useSearchParams().get("email") ?? "");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSending(true);
    setError(null);
    try {
      const to = email.trim();
      await forgotPassword(to);
      setSentTo(to);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't send a code");
    } finally {
      setSending(false);
    }
  }

  return (
    <main className="flex min-h-dvh items-center justify-center bg-background p-6">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle>{sentTo ? "Check your email" : "Reset your password"}</CardTitle>
        </CardHeader>
        <CardContent>
          {sentTo ? (
            <CodeStep
              email={sentTo}
              submitLabel="Set password and sign in"
              canSubmit={password.length >= MIN_PASSWORD}
              onSubmit={async (code) => {
                await resetPassword({ email: sentTo, code, password });
                router.push("/");
              }}
              onResend={() => forgotPassword(sentTo)}
              onBack={() => setSentTo(null)}
            >
              <Input
                type="password"
                autoComplete="new-password"
                minLength={MIN_PASSWORD}
                placeholder="New password (min. 8 characters)"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </CodeStep>
          ) : (
            <form onSubmit={send} className="flex flex-col gap-3">
              <p className="text-footnote text-muted-foreground">
                Enter your account's email and we'll send you a code to set a new password.
              </p>
              <Input
                type="email"
                required
                autoFocus
                autoComplete="email"
                placeholder="Email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
              {error && (
                <p role="alert" className="text-caption text-destructive">
                  {error}
                </p>
              )}
              <Button type="submit" disabled={sending} className="mt-1 justify-center">
                {sending && <Loader2 className="size-3.5 animate-spin" />}
                Send code
              </Button>
              <p className="mt-2 text-center text-footnote text-muted-foreground">
                <Link href="/signin" className="text-foreground underline underline-offset-2">
                  Back to sign in
                </Link>
              </p>
            </form>
          )}
        </CardContent>
      </Card>
    </main>
  );
}
