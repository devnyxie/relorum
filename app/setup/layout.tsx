"use client";

import { Suspense } from "react";
import { AppOverlays } from "@/components/app/app-overlays";
import { AppProviders, RequireAuth } from "@/components/app/app-providers";
import { SetupWizard } from "@/components/setup/setup-wizard";

// The wizard lives in the layout, not the page: the page remounts on every
// step change, which would cut each step's exit animation short. The step
// comes from the URL (/setup/<step>), and the page itself renders nothing.
export default function SetupLayout() {
  return (
    <AppProviders>
      <RequireAuth>
        {/* The bank step reads the consent callback's ?bank= result. */}
        <Suspense fallback={null}>
          <SetupWizard />
        </Suspense>
        <AppOverlays />
      </RequireAuth>
    </AppProviders>
  );
}
