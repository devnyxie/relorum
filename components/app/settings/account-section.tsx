"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { SiGithub, SiGoogle } from "@icons-pack/react-simple-icons";
import { toast } from "sonner";
import { useAuth } from "@/lib/auth-context";
import { getAccountSecurity, updateProfile, type AccountSecurity } from "@/lib/auth-api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SettingsRow, SettingsSection } from "./settings-list";
import { ChangePasswordDialog } from "./change-password-dialog";
import { DeleteAccountDialog } from "./delete-account-dialog";

const PROVIDERS = {
  google: { label: "Google", icon: SiGoogle },
  github: { label: "GitHub", icon: SiGithub },
} as const;

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

export function AccountSection() {
  const { user } = useAuth();
  const [security, setSecurity] = useState<AccountSecurity | null>(null);

  useEffect(() => {
    getAccountSecurity()
      .then(setSecurity)
      .catch(() => toast.error("Couldn't load how you sign in"));
  }, []);

  if (!user) return null;

  return (
    <div className="flex flex-col gap-8">
      <ProfileGroup firstName={user.first_name} lastName={user.last_name} email={user.email} createdAt={user.created_at} />
      <SignInGroup security={security} onPasswordSet={() => setSecurity((s) => s && { ...s, has_password: true })} />
      <DeleteGroup email={user.email} security={security} />
    </div>
  );
}

function ProfileGroup({
  firstName,
  lastName,
  email,
  createdAt,
}: {
  firstName: string;
  lastName: string;
  email: string;
  createdAt: string;
}) {
  const { refresh } = useAuth();
  const [first, setFirst] = useState(firstName);
  const [last, setLast] = useState(lastName);
  const [saving, setSaving] = useState(false);
  const dirty = first.trim() !== firstName || last.trim() !== lastName;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!first.trim()) return;
    setSaving(true);
    try {
      await updateProfile({ first_name: first.trim(), last_name: last.trim() });
      await refresh();
      toast.success("Name updated");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't update your name");
    } finally {
      setSaving(false);
    }
  }

  return (
    <SettingsSection title="Profile" description={`Member since ${formatDate(createdAt)}.`}>
      <form onSubmit={save} className="flex flex-col gap-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1.5 text-caption text-muted-foreground">
            First name
            <Input autoComplete="given-name" value={first} onChange={(e) => setFirst(e.target.value)} />
          </label>
          <label className="flex flex-col gap-1.5 text-caption text-muted-foreground">
            Last name
            <Input autoComplete="family-name" value={last} onChange={(e) => setLast(e.target.value)} />
          </label>
        </div>
        {dirty && (
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setFirst(firstName);
                setLast(lastName);
              }}
            >
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={saving || !first.trim()}>
              {saving && <Loader2 className="animate-spin" />}
              Save
            </Button>
          </div>
        )}
      </form>
      <SettingsRow label="Email" description="Changing your email isn't available yet.">
        <span className="truncate text-footnote text-muted-foreground">{email}</span>
      </SettingsRow>
    </SettingsSection>
  );
}

function SignInGroup({ security, onPasswordSet }: { security: AccountSecurity | null; onPasswordSet: () => void }) {
  const { logout } = useAuth();
  const router = useRouter();
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const hasPassword = security?.has_password ?? false;

  async function signOut() {
    setSigningOut(true);
    try {
      await logout();
      router.push("/marketing");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to sign out");
      setSigningOut(false);
    }
  }

  return (
    <SettingsSection title="Sign-in">
      <SettingsRow
        label="Password"
        description={
          security === null
            ? undefined
            : hasPassword
              ? "Changing it signs you out on every other device."
              : "Not set. You sign in with a linked account."
        }
      >
        <Button variant="outline" size="sm" disabled={security === null} onClick={() => setPasswordOpen(true)}>
          {hasPassword ? "Change" : "Set password"}
        </Button>
      </SettingsRow>
      {security?.logins.map((login) => {
        const { label, icon: Icon } = PROVIDERS[login.provider];
        return (
          <SettingsRow
            key={login.provider}
            leading={<Icon className="size-4 shrink-0 text-foreground" />}
            label={label}
            description={`Linked ${formatDate(login.linked_at)}`}
          />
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
        onOpenChange={setPasswordOpen}
        onDone={onPasswordSet}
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
