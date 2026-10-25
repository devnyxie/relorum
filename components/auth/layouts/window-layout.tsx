"use client";

import { HERO_HEADLINE } from "@/components/marketing/hero-copy";
import { BrandGradient } from "@/components/brand-gradient/brand-gradient";
import { fallbackBackground } from "@/components/brand-gradient/backdrops";
import { SplitLayout, VisualWindow } from "./frame";

const AUTH_BACKDROP = "still";

// The brand gradient, live, framed like a window beside the form.
export function WindowLayout({ children }: { children: React.ReactNode }) {
  return (
    <SplitLayout
      mobileVisual={<div className="absolute inset-0" style={{ background: fallbackBackground(AUTH_BACKDROP) }} />}
      visual={
        <VisualWindow>
          <BrandGradient backdrop={AUTH_BACKDROP} />
          <div className="absolute inset-x-0 bottom-0 h-1/2 bg-linear-to-t from-black/55 to-transparent" />
          <p className="absolute right-12 bottom-12 left-12 max-w-[16ch] text-[clamp(2rem,3.4vw,3.25rem)] leading-[1.04] font-semibold tracking-[-0.035em] text-white text-balance">
            {HERO_HEADLINE.join(" ")}
          </p>
        </VisualWindow>
      }
    >
      {children}
    </SplitLayout>
  );
}
