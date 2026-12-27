"use client";

import { useAuth } from "./auth-context";
import { APP_VERSION, hasUnseenRelease } from "./changelog";

// Whether this release's notes are still waiting for the user, saved to the
// account so every menu and device agrees.
export function useWhatsNew() {
  const { user, markVersionSeen } = useAuth();
  const unseen = !!user && hasUnseenRelease(user.last_seen_version, user.created_at);
  return { unseen, markSeen: () => { if (unseen) markVersionSeen(APP_VERSION); } };
}
