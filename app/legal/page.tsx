import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Legal Notice — Relorum",
  description: "Copyright and proprietary notice for Relorum.",
};

export default function LegalPage() {
  const year = new Date().getFullYear();

  return (
    <>
      <h1 className="font-heading mt-8 text-3xl font-semibold tracking-tight">
        Legal notice
      </h1>

      <div className="mt-8 space-y-6 text-sm leading-relaxed text-muted-foreground">
        <p>
          © {year} Tim Afanasiev. All rights reserved.
        </p>
        <p>
          The Relorum name, logo, visual design, source code, and all
          written content on this site are original work and protected
          under applicable copyright and trademark law. No part of this
          site may be reproduced, copied, or distributed in any form
          without prior written permission.
        </p>
        <p>
          This notice covers the specific design, code, and content of
          Relorum, the expression of the product, rather than any
          general concept it is built around.
        </p>
        <p>
          See also the{" "}
          <Link
            href="/legal/terms"
            className="text-foreground underline underline-offset-2 transition-colors hover:text-muted-foreground"
          >
            Terms of Service
          </Link>{" "}
          and{" "}
          <Link
            href="/legal/privacy"
            className="text-foreground underline underline-offset-2 transition-colors hover:text-muted-foreground"
          >
            Privacy Policy
          </Link>
          .
        </p>
        <p>
          For permissions or licensing questions, contact{" "}
          <a
            href="mailto:hello@relorum.com"
            className="text-foreground underline underline-offset-2 transition-colors hover:text-muted-foreground"
          >
            hello@relorum.com
          </a>
          .
        </p>
      </div>
    </>
  );
}
