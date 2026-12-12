"use client";

import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/lib/auth-context";
import {
  LAST_SIGN_IN_METHOD,
  REAUTH_REQUIRED,
  getAccountSecurity,
  oauthStartURL,
  unlinkLogin,
  type AccountSecurity,
  type OAuthProvider,
} from "@/lib/auth-api";
import { useConfirm } from "@/lib/use-confirm";
import { useSignOut } from "@/lib/use-sign-out";
import { Button } from "@/components/ui/button";
import { NameFields } from "../name-fields";
import { SettingsRow, SettingsSection } from "./settings-list";
import { ChangePasswordDialog } from "./change-password-dialog";
import { ChangeEmailDialog } from "./change-email-dialog";
import { AvatarRow } from "./avatar-row";
import { DeleteAccountDialog } from "./delete-account-dialog";
import { PROVIDERS, ReauthDialog } from "./reauth";
import { useInstanceStatus } from "@/lib/instance-api";

const PROVIDER_ORDER: OAuthProvider[] = ["google", "github"];

// What the server's link redirect reports back (server/user/oauth.go).
const LINK_ERRORS: Record<string, (label: string) => string> = {
  oauth_taken: (label) => `That ${label} login already belongs to another Relorum account.`,
  oauth_already_linked: (label) => `A different ${label} login is already connected.`,
  link_failed: (label) => `Couldn't connect ${label}. Try again.`,
};

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

export function AccountSection() {
  const { user } = useAuth();
  const [security, setSecurity] = useState<AccountSecurity | null>(null);

  const loadSecurity = useCallback(() => {
    getAccountSecurity()
      .then(setSecurity)
      .catch(() => toast.error("Couldn't load how you sign in"));
  }, []);
  useEffect(loadSecurity, [loadSecurity]);

  if (!user) return null;

  return (
    <div className="flex flex-col gap-8">
      <ProfileGroup
        firstName={user.first_name}
        lastName={user.last_name}
        email={user.email}
        createdAt={user.created_at}
        security={security}
      />
      <SignInGroup security={security} onChanged={loadSecurity} />
      <DeleteGroup email={user.email} security={security} />
    </div>
  );
}

function ProfileGroup({
  firstName,
  lastName,
  email,
  createdAt,
  security,
}: {
  firstName: string;
  lastName: string;
  email: string;
  createdAt: string;
  security: AccountSecurity | null;
}) {
  const [emailOpen, setEmailOpen] = useState(false);
  return (
    <SettingsSection title="Profile" description={`Member since ${formatDate(createdAt)}.`}>
      <AvatarRow />
      <NameFields firstName={firstName} lastName={lastName} />
      <SettingsRow label="Email" description={email}>
        <Button variant="outline" size="sm" disabled={security === null} onClick={() => setEmailOpen(true)}>
          Change
        </Button>
      </SettingsRow>
      <ChangeEmailDialog
        open={emailOpen}
        hasPassword={security?.has_password ?? false}
        providers={security?.logins.map((l) => l.provider) ?? []}
        onOpenChange={setEmailOpen}
      />
    </SettingsSection>
  );
}

type Pending = { kind: "link" | "unlink"; provider: OAuthProvider };

function SignInGroup({ security, onChanged }: { security: AccountSecurity | null; onChanged: () => void }) {
  const { signOut, signingOut } = useSignOut();
  const searchParams = useSearchParams();
  const { confirm, dialog } = useConfirm();
  const [passwordOpen, setPasswordOpen] = useState(false);
  // An action waiting on "confirm it's you".
  const [pending, setPending] = useState<Pending | null>(null);
  const hasPassword = security?.has_password ?? false;
  const linked = new Map(security?.logins.map((l) => [l.provider, l]) ?? []);
  const methods = (hasPassword ? 1 : 0) + linked.size;

  // The provider round-trip lands back here with its result.
  const linkedParam = searchParams.get("linked");
  const errorParam = searchParams.get("error");
  const providerParam = searchParams.get("provider") as OAuthProvider | null;
  useEffect(() => {
    if (!linkedParam && !errorParam) return;
    window.history.replaceState(null, "", window.location.pathname);
    const label = PROVIDERS[(linkedParam ?? providerParam) as OAuthProvider]?.label ?? "That login";
    if (linkedParam) {
      toast.success(`${label} connected`);
      onChanged();
    } else if (errorParam === REAUTH_REQUIRED && providerParam) {
      setPending({ kind: "link", provider: providerParam });
    } else if (errorParam && LINK_ERRORS[errorParam]) {
      toast.error(LINK_ERRORS[errorParam](label));
    }
  }, [linkedParam, errorParam, providerParam, onChanged]);

  function link(provider: OAuthProvider) {
    window.location.assign(oauthStartURL(provider, "link"));
  }

  async function unlink(provider: OAuthProvider) {
    try {
      await unlinkLogin(provider);
      toast.success(`${PROVIDERS[provider].label} disconnected`);
      onChanged();
    } catch (err) {
      const message = err instanceof Error ? err.message : "";
      if (message === REAUTH_REQUIRED) setPending({ kind: "unlink", provider });
      else if (message === LAST_SIGN_IN_METHOD) toast.error("Set a password first - it's your only way to sign in.");
      else toast.error(`Couldn't disconnect ${PROVIDERS[provider].label}`);
    }
  }

  async function confirmUnlink(provider: OAuthProvider) {
    const ok = await confirm({
      title: `Disconnect ${PROVIDERS[provider].label}?`,
      description: `You won't be able to sign in with ${PROVIDERS[provider].label} until you connect it again.`,
      confirmLabel: "Disconnect",
      destructive: true,
    });
    if (ok) unlink(provider);
  }

  // Only what this instance offers, plus anything already linked so it can be removed.
  const instance = useInstanceStatus();

  return (
    <SettingsSection title="Sign-in" description="Every way in opens the same account. Keep at least one.">
      {dialog}
      <SettingsRow
        label="Password"
        description={
          security === null
            ? undefined
            : hasPassword
              ? "Changing it signs you out on every other device."
              : "Not set. Add one so you're never locked out."
        }
      >
        <Button variant="outline" size="sm" disabled={security === null} onClick={() => setPasswordOpen(true)}>
          {hasPassword ? "Change" : "Set password"}
        </Button>
      </SettingsRow>
      {PROVIDER_ORDER.filter((p) => instance?.features[p] || linked.has(p)).map((provider) => {
        const { label, icon: Icon } = PROVIDERS[provider];
        const login = linked.get(provider);
        const onlyWayIn = !!login && methods === 1;
        return (
          <SettingsRow
            key={provider}
            leading={<Icon className="size-4 shrink-0 text-foreground" />}
            label={label}
            description={
              login ? (onlyWayIn ? "Your only way to sign in." : `Connected ${formatDate(login.linked_at)}`) : "Not connected"
            }
          >
            {security !== null &&
              (login ? (
                <Button variant="ghost" size="sm" disabled={onlyWayIn} onClick={() => confirmUnlink(provider)}>
                  Disconnect
                </Button>
              ) : (
                <Button variant="outline" size="sm" onClick={() => link(provider)}>
                  Connect
                </Button>
              ))}
          </SettingsRow>
        );
      })}
      <SettingsRow label="Sign out" description="On this device.">
        <Button variant="outline" size="sm" onClick={signOut} disabled={signingOut}>
          {signingOut && <Loader2 className="animate-spin" />}
          Sign out
        </Button>
      </SettingsRow>
      <ChangePasswordDialog
        open={passwordOpen}
        hasPassword={hasPassword}
        providers={[...linked.keys()]}
        onOpenChange={setPasswordOpen}
        onDone={onChanged}
      />
      <ReauthDialog
        open={pending !== null}
        onOpenChange={(open) => !open && setPending(null)}
        hasPassword={hasPassword}
        providers={[...linked.keys()]}
        onConfirmed={() => {
          const action = pending;
          setPending(null);
          if (action?.kind === "link") link(action.provider);
          else if (action) unlink(action.provider);
        }}
      />
    </SettingsSection>
  );
}

function DeleteGroup({ email, security }: { email: string; security: AccountSecurity | null }) {
  const [open, setOpen] = useState(false);
  return (
    <SettingsSection title="Delete account">
      <SettingsRow
        label="Delete your account and all its data"
        description="Permanently removes your account and everything in it. This can't be undone."
      >
        <Button variant="destructive" size="sm" disabled={security === null} onClick={() => setOpen(true)}>
          Delete
        </Button>
      </SettingsRow>
      <DeleteAccountDialog
        open={open}
        onOpenChange={setOpen}
        email={email}
        hasPassword={security?.has_password ?? false}
        providers={security?.logins.map((l) => l.provider) ?? []}
      />
    </SettingsSection>
  );
}
