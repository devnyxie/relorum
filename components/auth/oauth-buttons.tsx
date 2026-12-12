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
// Only the providers this instance has configured are offered.
export function OAuthButtons({
  flow,
  invite,
  providers,
}: {
  flow: "signup" | "signin";
  invite?: string;
  providers: OAuthProvider[];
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
    setPending(provider);
    rememberLogin(provider);
    window.location.assign(oauthStartURL(provider, flow, { invite }));
  }

  return (
    <div className={providers.length > 1 ? "grid grid-cols-2 gap-2.5" : "grid gap-2.5"}>
      {PROVIDERS.filter((p) => providers.includes(p.id)).map(({ id, label, Icon }) => (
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

export function enabledProviders(features: { google: boolean; github: boolean } | undefined): OAuthProvider[] {
  if (!features) return [];
  return PROVIDERS.map((p) => p.id).filter((id) => features[id]);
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
