"use client";

import { SiGoogle, SiGithub } from "@icons-pack/react-simple-icons";
import { Button } from "@/components/ui/button";
import { oauthStartURL } from "@/lib/auth-api";

// Navigates on click rather than rendering an href: the API origin can depend
// on window.location (see lib/api-config.ts), which doesn't exist during SSR.
export function OAuthButtons({ flow, inviteCode }: { flow: "signup" | "signin"; inviteCode?: string }) {
  return (
    <>
      <div className="my-4 flex items-center gap-3 text-caption2 text-muted-foreground">
        <div className="h-px flex-1 bg-border" />
        or
        <div className="h-px flex-1 bg-border" />
      </div>
      <Button
        type="button"
        variant="outline"
        className="w-full justify-center gap-2"
        onClick={() => window.location.assign(oauthStartURL("google", flow, { inviteCode }))}
      >
        <SiGoogle className="size-3.5" />
        Continue with Google
      </Button>
      <Button
        type="button"
        variant="outline"
        className="mt-2 w-full justify-center gap-2"
        onClick={() => window.location.assign(oauthStartURL("github", flow, { inviteCode }))}
      >
        <SiGithub className="size-3.5" />
        Continue with GitHub
      </Button>
    </>
  );
}
