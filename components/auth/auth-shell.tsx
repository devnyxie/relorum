"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { MotionConfig } from "motion/react";
import { me } from "@/lib/auth-api";
import { WindowLayout } from "./layouts/window-layout";

// Sign in, sign up and password reset share one shell, so moving between
// them keeps the visual running instead of starting it over.

// Someone already signed in has nothing to do here.
function useLeaveIfSignedIn() {
  const router = useRouter();
  useEffect(() => {
    let cancelled = false;
    me()
      .then((user) => !cancelled && user && router.replace("/"))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [router]);
}

export function AuthShell({ children }: { children: React.ReactNode }) {
  useLeaveIfSignedIn();

  return (
    <MotionConfig reducedMotion="user">
      <WindowLayout>{children}</WindowLayout>
    </MotionConfig>
  );
}
