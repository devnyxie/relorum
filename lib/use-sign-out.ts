"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useAuth } from "./auth-context";
import { leaveForSession } from "@/lib/session-nav";

export function useSignOut() {
  const { logout } = useAuth();
  const [signingOut, setSigningOut] = useState(false);

  async function signOut() {
    setSigningOut(true);
    try {
      await logout();
      leaveForSession("/signin");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to sign out");
      setSigningOut(false);
    }
  }

  return { signOut, signingOut };
}
