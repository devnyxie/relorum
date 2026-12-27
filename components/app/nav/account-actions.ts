"use client";

import { LogOut, Sparkles, type LucideIcon } from "lucide-react";
import type { SettingsGroupId } from "@/lib/settings-sections";
import { useSignOut } from "@/lib/use-sign-out";
import { useReleaseNotes } from "./release-notes";

export type AccountAction = {
  id: string;
  label: string;
  icon: LucideIcon;
  run: () => void;
  // The settings group it's listed with on phones; without one it comes last.
  group?: SettingsGroupId;
  dot?: boolean;
  disabled?: boolean;
  // Ends the session, so it's tinted.
  leaves?: boolean;
};

// What you can do from your account besides opening a settings page: the
// profile menu on desktop, rows of the settings screen on phones.
export function useAccountActions() {
  const notes = useReleaseNotes();
  const { signOut, signingOut } = useSignOut();
  const actions: AccountAction[] = [
    { id: "whats-new", label: notes.label, icon: Sparkles, run: notes.show, group: "about", dot: notes.unseen },
    { id: "sign-out", label: "Sign out", icon: LogOut, run: signOut, disabled: signingOut, leaves: true },
  ];
  // Render the dialog outside any menu, which unmounts what's inside it.
  return { actions, dialog: notes.dialog };
}
