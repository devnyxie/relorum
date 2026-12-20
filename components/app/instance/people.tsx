"use client";

import { PersonAvatar } from "@/components/app/person-avatar";
import { useCallback, useEffect, useState } from "react";
import { Check, Copy, Link2, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/lib/auth-context";
import { shortDate } from "@/lib/domain";
import {
  createInvite,
  inviteLink,
  listInvites,
  listMembers,
  removeMember,
  revokeInvite,
  setMemberRole,
  type Invite,
  type Member,
} from "@/lib/instance-api";
import { useConfirm } from "@/lib/use-confirm";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { SettingsLoading, SettingsRow, SettingsSection } from "@/components/app/settings/settings-list";

const day = (timestamp: string) => shortDate(timestamp.slice(0, 10));

function inviteState(invite: Invite): string {
  if (invite.accepted_at) return `Joined as ${invite.accepted_by_name ?? "a deleted account"}, ${day(invite.accepted_at)}`;
  if (invite.revoked_at) return `Revoked ${day(invite.revoked_at)}`;
  if (new Date(invite.expires_at) < new Date()) return `Expired ${day(invite.expires_at)}`;
  return `Open until ${day(invite.expires_at)}`;
}

const ROLE_OPTIONS = [
  { value: "member", label: "Member", detail: "Their own money only" },
  { value: "admin", label: "Admin", detail: "Also runs this instance" },
] as const;

const isOpen = (invite: Invite) => !invite.accepted_at && !invite.revoked_at && new Date(invite.expires_at) > new Date();

export function InstancePeople() {
  const { user } = useAuth();
  const { confirm, dialog } = useConfirm();
  const [members, setMembers] = useState<Member[] | null>(null);
  const [invites, setInvites] = useState<Invite[] | null>(null);

  const load = useCallback(async () => {
    try {
      const [m, i] = await Promise.all([listMembers(), listInvites()]);
      setMembers(m);
      setInvites(i);
    } catch {
      toast.error("Couldn't load people");
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function remove(member: Member) {
    const ok = await confirm({
      title: `Remove ${member.first_name}?`,
      description:
        "Their account and everything in it is deleted, and their bank connections are revoked. They can rejoin only with a new invite.",
      confirmLabel: "Remove",
      destructive: true,
    });
    if (!ok) return;
    try {
      await removeMember(member.id);
      setMembers((prev) => prev?.filter((m) => m.id !== member.id) ?? null);
      toast.success(`${member.first_name} removed`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't remove them");
    }
  }

  async function changeRole(member: Member, role: "admin" | "member") {
    try {
      await setMemberRole(member.id, role);
      setMembers((prev) => prev?.map((m) => (m.id === member.id ? { ...m, role } : m)) ?? null);
      toast.success(`${member.first_name} is now ${role === "admin" ? "an admin" : "a member"}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't change their role");
    }
  }

  // Only the owner changes roles or removes an admin; nobody removes the owner.
  const isOwner = user?.role === "owner";
  const canRemove = (m: Member) => m.id !== user?.id && m.role !== "owner" && (m.role === "member" || isOwner);

  async function revoke(invite: Invite) {
    try {
      await revokeInvite(invite.id);
      await load();
    } catch {
      toast.error("Couldn't revoke the invite");
    }
  }

  return (
    <div className="flex flex-col gap-8">
      {dialog}
      <SettingsSection title="Members">
        {members === null ? (
          <SettingsLoading />
        ) : (
          members.map((m) => (
            <SettingsRow
              key={m.id}
              leading={<PersonAvatar person={m} />}
              label={`${m.first_name} ${m.last_name}`.trim()}
              description={`${m.email} · ${m.role === "owner" ? "Owner" : `Joined ${day(m.created_at)}`}`}
            >
              <div className="flex items-center gap-1">
                {isOwner && m.role !== "owner" ? (
                  <Select
                    appearance="pill"
                    ariaLabel={`${m.first_name}'s role`}
                    value={m.role}
                    options={[...ROLE_OPTIONS]}
                    onChange={(role) => changeRole(m, role as "admin" | "member")}
                  />
                ) : (
                  m.role === "admin" && <span className="px-2 text-caption text-muted-foreground">Admin</span>
                )}
                {canRemove(m) && (
                  <Button variant="ghost" size="sm" onClick={() => remove(m)}>
                    Remove
                  </Button>
                )}
              </div>
            </SettingsRow>
          ))
        )}
      </SettingsSection>

      <NewInvite onCreated={load} />

      {invites && invites.length > 0 && (
        <SettingsSection title="Invites">
          {invites.map((invite) => (
            <SettingsRow key={invite.id} label={invite.note || "Invite"} description={inviteState(invite)}>
              {isOpen(invite) && (
                <Button variant="ghost" size="sm" onClick={() => revoke(invite)}>
                  Revoke
                </Button>
              )}
            </SettingsRow>
          ))}
        </SettingsSection>
      )}
    </div>
  );
}

// An invite link works once and is shown only here, right after it's made:
// the server keeps just its hash.
function NewInvite({ onCreated }: { onCreated: () => void }) {
  const [note, setNote] = useState("");
  const [creating, setCreating] = useState(false);
  const [link, setLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true);
    try {
      const invite = await createInvite({ note: note.trim() || undefined });
      setLink(inviteLink(invite.token));
      setNote("");
      setCopied(false);
      onCreated();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't create the invite");
    } finally {
      setCreating(false);
    }
  }

  async function copy() {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      toast.error("Couldn't copy - select the link instead");
    }
  }

  return (
    <SettingsSection
      title="Invite someone"
      description="Anyone with the link can create one account here, once, within 7 days."
    >
      <form onSubmit={create} className="flex flex-col gap-2 @sm:flex-row">
        <Input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={80}
          placeholder="Who it's for (optional)"
          aria-label="Who the invite is for"
        />
        <Button type="submit" variant="outline" disabled={creating} className="shrink-0">
          {creating ? <Loader2 className="animate-spin" /> : <Link2 />}
          Create link
        </Button>
      </form>
      {link && (
        <div className="flex flex-col gap-2 @sm:flex-row @sm:items-center">
          <Input readOnly value={link} onFocus={(e) => e.currentTarget.select()} aria-label="Invite link" className="font-mono text-caption" />
          <Button variant="secondary" onClick={copy} className="shrink-0">
            {copied ? <Check /> : <Copy />}
            {copied ? "Copied" : "Copy"}
          </Button>
        </div>
      )}
    </SettingsSection>
  );
}
