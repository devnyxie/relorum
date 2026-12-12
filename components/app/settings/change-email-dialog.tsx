"use client";

import { useState } from "react";
import { Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { REAUTH_REQUIRED, changeEmail, confirmEmailChange, type OAuthProvider } from "@/lib/auth-api";
import { useAuth } from "@/lib/auth-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AuthField } from "@/components/auth/auth-field";
import { PasswordInput } from "@/components/auth/password-input";
import { CodeInput } from "@/components/auth/code-step";
import { Dialog, DialogBody, DialogClose, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ProviderReauthButtons } from "./reauth";

export function ChangeEmailDialog({
  open,
  hasPassword,
  providers,
  onOpenChange,
}: {
  open: boolean;
  hasPassword: boolean;
  providers: OAuthProvider[];
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle>Change email</DialogTitle>
          <DialogClose>
            <X className="size-4" />
          </DialogClose>
        </DialogHeader>
        {open && <EmailFlow hasPassword={hasPassword} providers={providers} onDone={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function EmailFlow({ hasPassword, providers, onDone }: { hasPassword: boolean; providers: OAuthProvider[]; onDone: () => void }) {
  const { refresh } = useAuth();
  const [pending, setPending] = useState<string | null>(null);

  async function finish(email: string) {
    await refresh();
    toast.success(`Your email is now ${email}`);
    onDone();
  }

  return pending ? (
    <CodeForm email={pending} onConfirmed={() => finish(pending)} />
  ) : (
    <AddressForm hasPassword={hasPassword} providers={providers} onPending={setPending} onChanged={finish} />
  );
}

function AddressForm({
  hasPassword,
  providers,
  onPending,
  onChanged,
}: {
  hasPassword: boolean;
  providers: OAuthProvider[];
  onPending: (email: string) => void;
  onChanged: (email: string) => void;
}) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsReauth, setNeedsReauth] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const res = await changeEmail({ email, password });
      if (res.pending) onPending(res.pending);
      else onChanged(res.user?.email ?? email);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Couldn't change your email";
      if (message === REAUTH_REQUIRED) setNeedsReauth(true);
      else setError(message);
      setSaving(false);
    }
  }

  return (
    <DialogBody>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <AuthField label="New email">
          {({ id }) => (
            <Input id={id} type="email" autoComplete="email" autoFocus value={email} onChange={(e) => setEmail(e.target.value)} />
          )}
        </AuthField>
        {hasPassword && (
          <AuthField label="Password">
            {({ id }) => (
              <PasswordInput id={id} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
            )}
          </AuthField>
        )}
        {needsReauth && (
          <div role="alert" className="flex flex-col gap-2 rounded-lg border border-border p-3 text-caption text-muted-foreground">
            <p>For your safety, sign in again first. You&apos;ll come right back here.</p>
            <ProviderReauthButtons providers={providers} />
          </div>
        )}
        {error && (
          <p role="alert" className="text-caption text-destructive">
            {error}
          </p>
        )}
        <Button type="submit" disabled={saving || !email || (hasPassword && !password)} className="mt-1">
          {saving && <Loader2 className="animate-spin" />}
          Continue
        </Button>
      </form>
    </DialogBody>
  );
}

function CodeForm({ email, onConfirmed }: { email: string; onConfirmed: () => void }) {
  const [code, setCode] = useState("");
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function check(value: string) {
    setChecking(true);
    setError(null);
    try {
      await confirmEmailChange(value);
      onConfirmed();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't check the code");
      setCode("");
      setChecking(false);
    }
  }

  return (
    <DialogBody>
      <div className="flex flex-col gap-4">
        <p className="text-footnote text-muted-foreground">
          We sent a 6-digit code to <span className="text-foreground">{email}</span>. Enter it to make that your email.
        </p>
        <CodeInput value={code} onChange={setCode} onComplete={check} disabled={checking} invalid={!!error} />
        {error && (
          <p role="alert" className="text-caption text-destructive">
            {error}
          </p>
        )}
      </div>
    </DialogBody>
  );
}
