"use client";

import { useEffect } from "react";
import { MotionConfig } from "motion/react";
import { useRouter } from "next/navigation";
import { AppStateProvider } from "@/lib/app-state";
import type { AuthUser } from "@/lib/auth-api";
import { AuthProvider, useAuth } from "@/lib/auth-context";
import { DotMatrixLoader } from "@/components/ui/dot-matrix-loader";

// Everything a signed-in page needs above it, shared by the app shell and
// the setup wizard.
export function AppProviders({ children }: { children: React.ReactNode }) {
  return (
    <AuthProvider>
      <AppStateProvider>
        <MotionConfig reducedMotion="user">{children}</MotionConfig>
      </AppStateProvider>
    </AuthProvider>
  );
}

// middleware.ts already redirects signed-out visitors to /marketing based on
// cookie *presence* (cheap, no DB round-trip at the edge) - this is the
// authoritative follow-up, catching a cookie whose session has expired or
// been revoked. redirectFor sends a signed-in user elsewhere (e.g. /setup);
// the loader stays up through any redirect, so the page never flashes.
export function RequireAuth({
  children,
  redirectFor,
}: {
  children: React.ReactNode;
  redirectFor?: (user: AuthUser) => string | null;
}) {
  const { user, loading } = useAuth();
  const router = useRouter();
  const target = loading ? null : user ? (redirectFor?.(user) ?? null) : "/marketing";

  useEffect(() => {
    if (target) router.replace(target);
  }, [target, router]);

  if (loading || target) {
    return (
      <div className="flex h-dvh w-full items-center justify-center bg-background text-muted-foreground">
        <DotMatrixLoader size={32} />
      </div>
    );
  }
  return <>{children}</>;
}
