"use client";

import { useState } from "react";
import { Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { REAUTH_REQUIRED, changePassword, type OAuthProvider } from "@/lib/auth-api";
import { ProviderReauthButtons } from "./reauth";
import { Button } from "@/components/ui/button";
import { AuthField } from "@/components/auth/auth-field";
import { PasswordInput } from "@/components/auth/password-input";
import { NewPasswordFields } from "@/components/auth/new-password-fields";
import { isAcceptablePassword } from "@/lib/password-policy";
import { useAuth } from "@/lib/auth-context";
import { Dialog, DialogBody, DialogClose, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export function ChangePasswordDialog({
  open,
  hasPassword,
  providers,
  onOpenChange,
  onDone,
}: {
  open: boolean;
  hasPassword: boolean;
  providers: OAuthProvider[];
  onOpenChange: (open: boolean) => void;
  onDone: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle>{hasPassword ? "Change password" : "Set a password"}</DialogTitle>
          <DialogClose>
            <X className="size-4" />
          </DialogClose>
        </DialogHeader>
        {open && (
          <PasswordForm
            hasPassword={hasPassword}
            providers={providers}
            onDone={() => {
              onDone();
              onOpenChange(false);
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function PasswordForm({
  hasPassword,
  providers,
  onDone,
}: {
  hasPassword: boolean;
  providers: OAuthProvider[];
  onDone: () => void;
}) {
  const email = useAuth().user?.email;
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // A first password is a new way in, so it needs a recent sign-in.
  const [needsReauth, setNeedsReauth] = useState(false);

  const valid = isAcceptablePassword(next, confirm, email) && (!hasPassword || current !== "");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!valid) return;
    setSaving(true);
    setError(null);
    try {
      await changePassword({ current_password: current, new_password: next });
      toast.success(hasPassword ? "Password changed" : "Password set");
      onDone();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Couldn't save your password";
      if (message === REAUTH_REQUIRED) setNeedsReauth(true);
      else setError(message);
      setSaving(false);
    }
  }

  return (
    <DialogBody>
      <form onSubmit={submit} className="flex flex-col gap-4">
        {hasPassword && (
          <AuthField label="Current password">
            {({ id }) => (
              <PasswordInput
                id={id}
                autoComplete="current-password"
                value={current}
                onChange={(e) => setCurrent(e.target.value)}
                autoFocus
              />
            )}
          </AuthField>
        )}
        <NewPasswordFields
          label="New password"
          password={next}
          confirm={confirm}
          email={email}
          onPasswordChange={setNext}
          onConfirmChange={setConfirm}
          autoFocus={!hasPassword}
        />
        {needsReauth && (
          <div role="alert" className="flex flex-col gap-2 rounded-lg border border-border p-3 text-caption text-muted-foreground">
            <p>For your safety, sign in again first. You'll come right back here.</p>
            <ProviderReauthButtons providers={providers} />
          </div>
        )}
        {error && (
          <p role="alert" className="text-caption text-destructive">
            {error}
          </p>
        )}
        <Button type="submit" disabled={!valid || saving} className="mt-1">
          {saving && <Loader2 className="animate-spin" />}
          {hasPassword ? "Change password" : "Set password"}
        </Button>
      </form>
    </DialogBody>
  );
}
