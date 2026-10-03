"use client";

import { Suspense, useEffect, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Loader2, OctagonX } from "lucide-react";
import { SiGoogle, SiGithub } from "@icons-pack/react-simple-icons";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { login, googleAuthURL, githubAuthURL } from "@/lib/auth-api";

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

  useEffect(() => {
    const error = searchParams.get("error");
    if (error) setFormError(oauthErrorMessages[error] ?? "Sign-in failed. Please try again.");
  }, [searchParams]);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoading(true);
    setFormError(null);
    try {
      await login({ email, password });
      router.push("/");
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
          <CardTitle>Sign in</CardTitle>
        </CardHeader>
        <CardContent>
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
            <Button type="submit" disabled={loading} className="mt-1 justify-center">
              {loading && <Loader2 className="size-3.5 animate-spin" />}
              Sign in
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
            render={<a href={googleAuthURL("signin")} />}
          >
            <SiGoogle className="size-3.5" />
            Continue with Google
          </Button>
          <Button
            variant="outline"
            className="mt-2 w-full justify-center gap-2"
            nativeButton={false}
            render={<a href={githubAuthURL("signin")} />}
          >
            <SiGithub className="size-3.5" />
            Continue with GitHub
          </Button>
          <p className="mt-4 text-center text-footnote text-muted-foreground">
            Need an account?{" "}
            <Link href="/signup" className="text-foreground underline underline-offset-2">
              Sign up
            </Link>
          </p>
        </CardContent>
      </Card>
    </main>
  );
}
