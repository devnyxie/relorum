import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Legal Notice — JinseiLoop",
  description: "Copyright and proprietary notice for JinseiLoop.",
};

export default function LegalPage() {
  const year = new Date().getFullYear();

  return (
    <main className="min-h-screen bg-background text-foreground">
      <div className="mx-auto w-full max-w-2xl px-6 py-20">
        <a
          href="/"
          className="text-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          ← JinseiLoop
        </a>

        <h1 className="font-heading mt-8 text-3xl font-semibold tracking-tight">
          Legal notice
        </h1>

        <div className="mt-8 space-y-6 text-sm leading-relaxed text-muted-foreground">
          <p>
            © {year} Tim Afanasiev. All rights reserved.
          </p>
          <p>
            The JinseiLoop name, logo, visual design, source code, and all
            written content on this site are original work and protected
            under applicable copyright and trademark law. No part of this
            site may be reproduced, copied, or distributed in any form
            without prior written permission.
          </p>
          <p>
            This notice covers the specific design, code, and content of
            JinseiLoop, the expression of the product, rather than any
            general concept it is built around.
          </p>
          <p>
            For permissions or licensing questions, contact{" "}
            <a
              href="mailto:hello@jinseiloop.com"
              className="text-foreground underline underline-offset-2 transition-colors hover:text-muted-foreground"
            >
              hello@jinseiloop.com
            </a>
            .
          </p>
        </div>
      </div>
    </main>
  );
}
