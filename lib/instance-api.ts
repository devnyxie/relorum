"use client";

import { useEffect, useState } from "react";
import { apiRequest } from "./api-config";

// What this self-hosted instance offers; see server/instance.
export interface InstanceStatus {
  // Nobody has signed up yet: the first account will own the instance.
  needs_owner: boolean;
  features: { bank: boolean; mail: boolean; google: boolean; github: boolean };
  version: string;
}

let statusRequest: Promise<InstanceStatus> | null = null;

export function getInstanceStatus(): Promise<InstanceStatus> {
  statusRequest ??= apiRequest<InstanceStatus>("/instance").catch((err) => {
    statusRequest = null;
    throw err;
  });
  return statusRequest;
}

// null while loading; the error state is a status nobody can act on, so the
// page falls back to the plain sign-in form.
export function useInstanceStatus(): InstanceStatus | null {
  const [status, setStatus] = useState<InstanceStatus | null>(null);
  useEffect(() => {
    let live = true;
    getInstanceStatus().then((s) => live && setStatus(s), () => {});
    return () => {
      live = false;
    };
  }, []);
  return status;
}

export function previewInvite(token: string): Promise<{ invited_by: string }> {
  return apiRequest(`/instance/invites/preview?token=${encodeURIComponent(token)}`);
}

export interface Invite {
  id: string;
  note: string | null;
  created_at: string;
  expires_at: string;
  accepted_at: string | null;
  accepted_by_name: string | null;
  revoked_at: string | null;
}

export interface CreatedInvite extends Invite {
  // Shown once; the server only keeps its hash.
  token: string;
}

export interface Member {
  id: string;
  first_name: string;
  last_name: string;
  email: string;
  role: "owner" | "member";
  created_at: string;
  avatar_updated_at: string | null;
}

export const listInvites = () => apiRequest<Invite[]>("/instance/invites");
export const createInvite = (input: { note?: string; days?: number }) =>
  apiRequest<CreatedInvite>("/instance/invites", { method: "POST", body: JSON.stringify(input) });
export const revokeInvite = (id: string) => apiRequest<void>(`/instance/invites/${id}`, { method: "DELETE" });
export const listMembers = () => apiRequest<Member[]>("/instance/members");
export const removeMember = (id: string) => apiRequest<void>(`/instance/members/${id}`, { method: "DELETE" });

export function inviteLink(token: string): string {
  return `${window.location.origin}/signup?invite=${encodeURIComponent(token)}`;
}
