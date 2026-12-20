"use client";

import { useEffect, useState } from "react";
import { apiRequest, apiUrl } from "./api-config";
import type { Role } from "./auth-api";
import type { ReportReason } from "./bank-api";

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
  role: Role;
  created_at: string;
  avatar_updated_at: string | null;
}

export const sendTestEmail = () =>
  apiRequest<{ sent_to: string }>("/instance/mail/test", { method: "POST" });
export const listInvites = () => apiRequest<Invite[]>("/instance/invites");
export const createInvite = (input: { note?: string; days?: number }) =>
  apiRequest<CreatedInvite>("/instance/invites", { method: "POST", body: JSON.stringify(input) });
export const revokeInvite = (id: string) => apiRequest<void>(`/instance/invites/${id}`, { method: "DELETE" });
export const listMembers = () => apiRequest<Member[]>("/instance/members");
export const removeMember = (id: string) => apiRequest<void>(`/instance/members/${id}`, { method: "DELETE" });
// Owner only.
export const setMemberRole = (id: string, role: Exclude<Role, "owner">) =>
  apiRequest<void>(`/instance/members/${id}/role`, { method: "PUT", body: JSON.stringify({ role }) });

export function inviteLink(token: string): string {
  return `${window.location.origin}/signup?invite=${encodeURIComponent(token)}`;
}

// Owner and admins, like every /instance route except the status and invite preview.
export interface ReportedTransaction {
  id: string;
  reporter_email: string;
  counterparty_name: string | null;
  description: string | null;
  category: string | null;
  amount: string | null;
  currency: string | null;
  reason: ReportReason;
  note: string | null;
  suggested_title: string | null;
  suggested_category: string | null;
  created_at: string;
}

export async function listReportedTransactions(): Promise<ReportedTransaction[]> {
  const res = await fetch(apiUrl("/instance/reports"), { credentials: "include" });
  if (!res.ok) throw new Error("failed to load reported transactions");
  return res.json();
}

export async function dismissReportedTransaction(id: string): Promise<void> {
  const res = await fetch(apiUrl(`/instance/reports/${encodeURIComponent(id)}`), {
    method: "DELETE",
    credentials: "include",
  });
  if (!res.ok) throw new Error("failed to dismiss report");
}

export interface CorrectionSuggestion {
  counterparty_name: string;
  category: string;
  count: number;
  last_seen: string;
  sample_description: string | null;
  suggested_pattern: string;
}

export async function getCorrectionSuggestions(): Promise<CorrectionSuggestion[]> {
  const res = await fetch(apiUrl("/instance/category-suggestions"), {
    credentials: "include",
  });
  if (!res.ok) throw new Error("failed to load suggestions");
  return res.json();
}

export interface FxSourceStatus {
  id: string;
  name: string;
  priority: number;
  // null: never stale (legally fixed rates).
  maxStalenessDays: number | null;
  firstDate: string | null;
  lastDate: string | null;
  observations: number;
  lastSuccessAt: string | null;
  lastError: string | null;
  lastErrorAt: string | null;
}

export interface FxStatus {
  sources: FxSourceStatus[];
  coverage: {
    firstDay: string | null;
    lastDay: string | null;
    currencies: number;
    // Display currencies with no rate on the latest day.
    missingSelectable: string[];
  };
}

export async function getFxStatus(): Promise<FxStatus> {
  const res = await fetch(apiUrl("/instance/fx"), { credentials: "include" });
  if (!res.ok) throw new Error("failed to load exchange rate status");
  return res.json();
}

export interface PlaceDataset {
  country: string;
  places: number;
  imported_at: string;
}

export const listPlaceDatasets = () => apiRequest<PlaceDataset[]>("/instance/places");
