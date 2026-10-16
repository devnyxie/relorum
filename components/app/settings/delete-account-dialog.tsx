"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, X } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { REAUTH_REQUIRED, deleteAccount, githubAuthURL, googleAuthURL, type LinkedLogin } from "@/lib/auth-api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogBody, DialogClose, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

const WHAT_GOES = [
  "Every tracked item, its history and page",
  "Goals and their progress",
  "Bank connections, synced transactions and your categorizations",
  "Tags and uploaded icons",
];

export function DeleteAccountDialog({
  open,
  onOpenChange,
  email,
  hasPassword,
  providers,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  email: string;
  hasPassword: boolean;
  providers: LinkedLogin["provider"][];
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle>Delete your account?</DialogTitle>
          <DialogClose>
            <X className="size-4" />
          </DialogClose>
        </DialogHeader>
        {open && (
          <DeleteForm email={email} hasPassword={hasPassword} providers={providers} onCancel={() => onOpenChange(false)} />
        )}
      </DialogContent>
    </Dialog>
  );
}

const REAUTH_URL = { google: googleAuthURL, github: githubAuthURL } as const;
const PROVIDER_LABEL = { google: "Google", github: "GitHub" } as const;

function DeleteForm({
  email,
  hasPassword,
  providers,
  onCancel,
}: {
  email: string;
  hasPassword: boolean;
  providers: LinkedLogin["provider"][];
  onCancel: () => void;
}) {
  const { refresh } = useAuth();
  const router = useRouter();
  const [typedEmail, setTypedEmail] = useState("");
  const [password, setPassword] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsReauth, setNeedsReauth] = useState(false);

  const emailMatches = typedEmail.trim().toLowerCase() === email.toLowerCase();
  const ready = emailMatches && (!hasPassword || password !== "");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!ready) return;
    setDeleting(true);
    setError(null);
    try {
      await deleteAccount({ email: typedEmail.trim(), password });
      await refresh();
      router.replace("/marketing");
    } catch (err) {
      const message = err instanceof Error ? err.message : "Couldn't delete your account";
      if (message === REAUTH_REQUIRED) setNeedsReauth(true);
      else setError(message);
      setDeleting(false);
    }
  }

  return (
    <DialogBody>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <div className="flex flex-col gap-2 text-footnote text-muted-foreground">
          <p>This permanently deletes:</p>
          <ul className="flex list-disc flex-col gap-1 pl-5">
            {WHAT_GOES.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          <p>Your bank consents are revoked too. There's no undo.</p>
        </div>

        <label className="flex flex-col gap-1.5 text-caption text-muted-foreground">
          <span>
            Type <span className="font-medium text-foreground">{email}</span> to confirm
          </span>
          <Input
            autoComplete="off"
            spellCheck={false}
            value={typedEmail}
            onChange={(e) => setTypedEmail(e.target.value)}
            autoFocus
          />
        </label>

        {hasPassword && (
          <label className="flex flex-col gap-1.5 text-caption text-muted-foreground">
            Password
            <Input
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
        )}

        {needsReauth && (
          <div role="alert" className="flex flex-col gap-2 rounded-lg border border-border p-3 text-caption text-muted-foreground">
            <p>
              For your safety, sign in again first, then come back here within 10 minutes to finish deleting.
            </p>
            <div className="flex gap-2">
              {providers.map((p) => (
                <Button
                  key={p}
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => window.location.assign(REAUTH_URL[p]("signin"))}
                >
                  Sign in with {PROVIDER_LABEL[p]}
                </Button>
              ))}
            </div>
          </div>
        )}
        {error && (
          <p role="alert" className="text-caption text-destructive">
            {error}
          </p>
        )}

        <div className="flex gap-2">
          <Button type="button" variant="outline" className="flex-1" onClick={onCancel}>
            Cancel
          </Button>
          <Button type="submit" variant="destructive" className="flex-1" disabled={!ready || deleting}>
            {deleting && <Loader2 className="animate-spin" />}
            Delete forever
          </Button>
        </div>
      </form>
    </DialogBody>
  );
}
