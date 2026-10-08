"use client";

import { useState } from "react";
import { useAuth } from "./auth-context";
import { updateLastSeenVersion } from "./auth-api";
import { APP_VERSION, hasUnseenRelease } from "./changelog";

// Whether this release's notes are still waiting for the user. Dismissing
// hides them at once and is saved to the account, so other devices agree.
export function useWhatsNew() {
  const { user } = useAuth();
  const [dismissed, setDismissed] = useState(false);
  const unseen = !!user && !dismissed && hasUnseenRelease(user.last_seen_version, user.created_at);

  function markSeen() {
    if (!unseen) return;
    setDismissed(true);
    // Best effort: if it fails, the notes come back on the next load.
    updateLastSeenVersion(APP_VERSION).catch(() => {});
  }

  return { unseen, markSeen };
}
