"use client";

import { useState } from "react";
import { Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { REAUTH_REQUIRED, changePassword, type OAuthProvider } from "@/lib/auth-api";
import { ProviderReauthButtons } from "./reauth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogBody, DialogClose, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

const MIN_LENGTH = 8;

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
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // A first password is a new way in, so it needs a recent sign-in.
  const [needsReauth, setNeedsReauth] = useState(false);

  const mismatch = confirm !== "" && confirm !== next;
  const valid = next.length >= MIN_LENGTH && confirm === next && (!hasPassword || current !== "");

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
      <form onSubmit={submit} className="flex flex-col gap-3">
        {hasPassword && (
          <Input
            type="password"
            autoComplete="current-password"
            placeholder="Current password"
            aria-label="Current password"
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
            autoFocus
          />
        )}
        <Input
          type="password"
          autoComplete="new-password"
          placeholder={`New password (${MIN_LENGTH}+ characters)`}
          aria-label="New password"
          value={next}
          onChange={(e) => setNext(e.target.value)}
          autoFocus={!hasPassword}
        />
        <Input
          type="password"
          autoComplete="new-password"
          placeholder="Repeat new password"
          aria-label="Repeat new password"
          aria-invalid={mismatch}
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
        />
        {needsReauth && (
          <div role="alert" className="flex flex-col gap-2 rounded-lg border border-border p-3 text-caption text-muted-foreground">
            <p>For your safety, sign in again first. You'll come right back here.</p>
            <ProviderReauthButtons providers={providers} />
          </div>
        )}
        {(mismatch || error) && (
          <p role="alert" className="text-caption text-destructive">
            {mismatch ? "The passwords don't match" : error}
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
