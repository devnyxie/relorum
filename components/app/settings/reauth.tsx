"use client";

import { useState } from "react";
import { Loader2, X } from "lucide-react";
import { SiGithub, SiGoogle } from "@icons-pack/react-simple-icons";
import { oauthStartURL, reauthenticate, type OAuthProvider } from "@/lib/auth-api";
import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogClose, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

export const PROVIDERS = {
  google: { label: "Google", icon: SiGoogle },
  github: { label: "GitHub", icon: SiGithub },
} as const satisfies Record<OAuthProvider, unknown>;

const RETURN_TO = "/settings/account";

// Signing in again with a linked login, landing back on Settings with a
// fresh session.
export function ProviderReauthButtons({ providers }: { providers: OAuthProvider[] }) {
  return (
    <div className="flex flex-wrap gap-2">
      {providers.map((p) => {
        const { label, icon: Icon } = PROVIDERS[p];
        return (
          <Button
            key={p}
            type="button"
            variant="outline"
            size="sm"
            onClick={() => window.location.assign(oauthStartURL(p, "signin", { returnTo: RETURN_TO }))}
          >
            <Icon className="size-3.5" />
            Sign in with {label}
          </Button>
        );
      })}
    </div>
  );
}

// "Confirm it's you" before changing how the account signs in: the
// password when there is one, else a fresh sign-in with a linked login.
export function ReauthDialog({
  open,
  onOpenChange,
  hasPassword,
  providers,
  onConfirmed,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  hasPassword: boolean;
  providers: OAuthProvider[];
  onConfirmed: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle>Confirm it's you</DialogTitle>
          <DialogClose>
            <X className="size-4" />
          </DialogClose>
        </DialogHeader>
        <DialogBody>
          {open && (hasPassword ? <PasswordConfirm onConfirmed={onConfirmed} /> : (
            <div className="flex flex-col gap-3">
              <p className="text-footnote text-muted-foreground">
                For your safety, sign in again first. You'll come right back here.
              </p>
              <ProviderReauthButtons providers={providers} />
            </div>
          ))}
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}

function PasswordConfirm({ onConfirmed }: { onConfirmed: () => void }) {
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
          await reauthenticate(password);
          onConfirmed();
        } catch (err) {
          setError(err instanceof Error ? err.message : "Couldn't confirm your password");
          setBusy(false);
        }
      }}
    >
      <p className="text-footnote text-muted-foreground">Enter your password to continue.</p>
      <Input
        type="password"
        autoFocus
        autoComplete="current-password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
      />
      {error && (
        <p role="alert" className="text-caption text-destructive">
          {error}
        </p>
      )}
      <Button type="submit" className="pointer-fine:self-end" disabled={busy || !password}>
        {busy && <Loader2 className="animate-spin" />}
        Continue
      </Button>
    </form>
  );
}
