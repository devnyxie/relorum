"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { me, logout as apiLogout, updateLastSeenVersion, updatePreferences, type AuthUser, type Preferences } from "./auth-api";

type AuthState = {
  user: AuthUser | null;
  loading: boolean;
  refresh: () => Promise<void>;
  logout: () => Promise<void>;
  // Shows at once, then saves; put back and thrown when the save fails.
  changePreferences: (patch: Partial<Preferences>) => Promise<void>;
  markVersionSeen: (version: string) => void;
};

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    setUser(await me());
  }, []);

  useEffect(() => {
    refresh().finally(() => setLoading(false));
  }, [refresh]);

  const logout = useCallback(async () => {
    await apiLogout();
    setUser(null);
  }, []);

  const markVersionSeen = useCallback((version: string) => {
    setUser((u) => u && { ...u, last_seen_version: version });
    // Best effort: if it fails, the notes come back on the next load.
    updateLastSeenVersion(version).catch(() => {});
  }, []);

  // One save at a time, so quick changes reach the server in order.
  const saving = useRef<Promise<unknown>>(Promise.resolve());
  const preferences = user?.preferences;
  const changePreferences = useCallback(
    async (patch: Partial<Preferences>) => {
      if (!preferences) return;
      const apply = (values: Partial<Preferences>) =>
        setUser((u) => u && { ...u, preferences: { ...u.preferences, ...values } });
      const before = Object.fromEntries(
        (Object.keys(patch) as (keyof Preferences)[]).map((key) => [key, preferences[key]]),
      ) as Partial<Preferences>;
      apply(patch);
      const save = saving.current.then(() => updatePreferences(patch));
      saving.current = save.catch(() => {});
      try {
        await save;
      } catch (err) {
        apply(before);
        throw err;
      }
    },
    [preferences],
  );

  return (
    <AuthContext.Provider value={{ user, loading, refresh, logout, changePreferences, markVersionSeen }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}

// The signed-in user's primary currency, "" until the user has loaded. formatPrice
// treats "" as "no symbol yet", so nothing ever renders in a guessed currency.
export function usePrimaryCurrency(): string {
  return useAuth().user?.primary_currency ?? "";
}
