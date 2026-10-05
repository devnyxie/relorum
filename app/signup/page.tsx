"use client";

import { browserTimezone, guessCurrency } from "@/lib/regions";
import { Suspense, useEffect, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Loader2, OctagonX } from "lucide-react";
import { SiGoogle, SiGithub } from "@icons-pack/react-simple-icons";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { signup, googleAuthURL, githubAuthURL } from "@/lib/auth-api";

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

  useEffect(() => {
    const error = searchParams.get("error");
    if (error) setFormError(oauthErrorMessages[error] ?? "Sign-in failed. Please try again.");
  }, [searchParams]);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoading(true);
    setFormError(null);
    try {
      await signup({
        firstName,
        lastName,
        email,
        password,
        inviteCode,
        currency: guessCurrency(),
        timezone: browserTimezone(),
      });
      router.push("/");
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
          <CardTitle>Sign up</CardTitle>
        </CardHeader>
        <CardContent>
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
          <div className="my-4 flex items-center gap-3 text-caption2 text-muted-foreground">
            <div className="h-px flex-1 bg-border" />
            or
            <div className="h-px flex-1 bg-border" />
          </div>
          <Button
            variant="outline"
            className="w-full justify-center gap-2"
            nativeButton={false}
            render={<a href={googleAuthURL("signup", inviteCode)} />}
          >
            <SiGoogle className="size-3.5" />
            Continue with Google
          </Button>
          <Button
            variant="outline"
            className="mt-2 w-full justify-center gap-2"
            nativeButton={false}
            render={<a href={githubAuthURL("signup", inviteCode)} />}
          >
            <SiGithub className="size-3.5" />
            Continue with GitHub
          </Button>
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
        </CardContent>
      </Card>
    </main>
  );
}
