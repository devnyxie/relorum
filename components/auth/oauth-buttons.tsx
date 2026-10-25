"use client";

import { useEffect, useState } from "react";
import { SiGithub, SiGoogle } from "@icons-pack/react-simple-icons";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { oauthStartURL, type OAuthProvider } from "@/lib/auth-api";
import { readLastLogin, rememberLogin, type LoginMethod } from "@/lib/last-login";

const PROVIDERS: { id: OAuthProvider; label: string; Icon: typeof SiGoogle }[] = [
  { id: "google", label: "Google", Icon: SiGoogle },
  { id: "github", label: "GitHub", Icon: SiGithub },
];

// Navigates on click rather than rendering an href: the API origin can depend
// on window.location (see lib/api-config.ts), which doesn't exist during SSR.
// `canStart` lets the page stop a flow it knows will bounce (no invite code).
export function OAuthButtons({
  flow,
  inviteCode,
  canStart,
}: {
  flow: "signup" | "signin";
  inviteCode?: string;
  canStart?: () => boolean;
}) {
  const [pending, setPending] = useState<OAuthProvider | null>(null);
  const [lastUsed, setLastUsed] = useState<LoginMethod | null>(null);

  useEffect(() => {
    if (flow === "signin") setLastUsed(readLastLogin());
    // The browser's back button restores this page with the spinner frozen.
    const reset = (e: PageTransitionEvent) => e.persisted && setPending(null);
    window.addEventListener("pageshow", reset);
    return () => window.removeEventListener("pageshow", reset);
  }, [flow]);

  function start(provider: OAuthProvider) {
    if (canStart && !canStart()) return;
    setPending(provider);
    rememberLogin(provider);
    window.location.assign(oauthStartURL(provider, flow, { inviteCode: inviteCode?.trim() }));
  }

  return (
    <div className="grid grid-cols-2 gap-2.5">
      {PROVIDERS.map(({ id, label, Icon }) => (
        <Button
          key={id}
          type="button"
          variant="outline"
          disabled={pending !== null}
          onClick={() => start(id)}
          className="relative h-10 justify-center gap-2 pointer-coarse:h-11"
        >
          {pending === id ? <Loader2 className="size-3.5 animate-spin" /> : <Icon className="size-3.5" />}
          {label}
          {lastUsed === id && (
            <span className="absolute -top-2 right-2 rounded-full border border-border-strong bg-raised px-1.5 text-[10px] leading-4 font-medium text-foreground/80">
              Last used
            </span>
          )}
        </Button>
      ))}
    </div>
  );
}

export function OrDivider({ children = "or" }: { children?: React.ReactNode }) {
  return (
    <div className="my-6 flex items-center gap-3 text-caption text-muted-foreground">
      <div className="h-px flex-1 bg-border-strong" />
      {children}
      <div className="h-px flex-1 bg-border-strong" />
    </div>
  );
}
