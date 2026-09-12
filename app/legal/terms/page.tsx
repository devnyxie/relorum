import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Terms of Service — Relorum",
  description: "The terms that govern use of Relorum.",
};

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-3">
      <h2 className="text-base font-medium text-foreground">{title}</h2>
      <div className="space-y-3 text-sm leading-relaxed text-muted-foreground">
        {children}
      </div>
    </section>
  );
}

export default function TermsPage() {
  const updated = "September 10, 2026";

  return (
    <>
      <h1 className="font-heading mt-8 text-3xl font-semibold tracking-tight">
        Terms of Service
      </h1>
      <p className="mt-2 text-sm text-muted-foreground">
        Last updated: {updated}
      </p>

      <div className="mt-10 space-y-10">
        <Section title="1. Acceptance">
          <p>
            Relorum is operated by Tim Afanasiev (&ldquo;we&rdquo;,
            &ldquo;us&rdquo;). By creating an account or otherwise using
            Relorum (the &ldquo;Service&rdquo;), you agree to these Terms and
            to our{" "}
            <Link
              href="/legal/privacy"
              className="text-foreground underline underline-offset-2 hover:text-muted-foreground"
            >
              Privacy Policy
            </Link>
            . If you do not agree, do not use the Service.
          </p>
        </Section>

        <Section title="2. What Relorum is">
          <p>
            Relorum is a personal tracker for recurring things in your life
            — subscriptions, bills, warranties, and everyday consumables —
            and, optionally, for the bank transactions that pay for them. It
            is provided to help you keep track of your own commitments and
            spending. It is not a bank, a payment service, a broker, or a
            source of financial, tax, or legal advice, and nothing in the
            Service should be treated as such.
          </p>
        </Section>

        <Section title="3. Beta status">
          <p>
            Relorum is in active development and is currently invite-only.
            Features, categorization logic, and the data model may change,
            and we may need to reset or migrate data as the Service evolves.
            The Service is provided on an &ldquo;as is&rdquo; and &ldquo;as
            available&rdquo; basis, without uptime or availability
            guarantees, until it reaches general availability.
          </p>
        </Section>

        <Section title="4. Your account">
          <p>
            Access currently requires a valid invite code. You are
            responsible for the accuracy of the account details you provide,
            for keeping your password confidential, and for all activity
            that happens under your account. Tell us right away at{" "}
            <a
              href="mailto:hello@relorum.com"
              className="text-foreground underline underline-offset-2 hover:text-muted-foreground"
            >
              hello@relorum.com
            </a>{" "}
            if you suspect unauthorized access.
          </p>
        </Section>

        <Section title="5. Connecting a bank account">
          <p>
            If you choose to connect a bank account, Relorum retrieves your
            account and transaction data through Enable Banking, a licensed
            open-banking (PSD2) account information service provider. You
            authorize that access directly with your bank through Enable
            Banking&rsquo;s consent flow, for a period you control, and you
            can revoke it at any time — from within Relorum or directly with
            your bank. We only ever read this data to power the tracking and
            categorization features you use; we cannot move money or
            initiate payments. Details on what is retrieved and how it is
            stored are in the{" "}
            <Link
              href="/legal/privacy"
              className="text-foreground underline underline-offset-2 hover:text-muted-foreground"
            >
              Privacy Policy
            </Link>
            .
          </p>
        </Section>

        <Section title="6. Acceptable use">
          <p>
            Use Relorum only for your own personal, non-commercial tracking
            of your own recurring items and finances. You agree not to: use
            an invite code you were not given for your own use, attempt to
            access another user&rsquo;s account or data, probe, scan, or
            interfere with the Service&rsquo;s infrastructure, or use the
            Service to store or process data belonging to someone else
            without their consent.
          </p>
        </Section>

        <Section title="7. Your content">
          <p>
            You keep ownership of the information you enter into Relorum
            (item names, notes, and similar). You grant us the limited
            right to store and process it solely to operate and improve the
            Service for you. You are responsible for making sure you have
            the right to enter any data you add.
          </p>
        </Section>

        <Section title="8. Termination">
          <p>
            You may stop using Relorum and ask us to delete your account at
            any time by emailing{" "}
            <a
              href="mailto:hello@relorum.com"
              className="text-foreground underline underline-offset-2 hover:text-muted-foreground"
            >
              hello@relorum.com
            </a>
            . We may suspend or terminate access if these Terms are
            violated, if an invite code was misused, or if we discontinue
            the Service, and we will make a reasonable effort to give you
            notice and a chance to export your data first.
          </p>
        </Section>

        <Section title="9. Disclaimers and liability">
          <p>
            Relorum is a personal-tracking tool built and maintained by a
            small team while in beta. To the fullest extent permitted by
            law, the Service is provided without warranties of any kind, and
            we are not liable for indirect, incidental, or consequential
            damages, or for decisions you make based on the information
            Relorum shows you — including categorization, predictions, or
            reminders, which are estimates and can be wrong. Nothing in
            these Terms limits liability that cannot be limited under
            applicable law, including under EU/Polish consumer protection
            rules where they apply to you.
          </p>
        </Section>

        <Section title="10. Changes to these terms">
          <p>
            We may update these Terms as the Service changes. If we make a
            material change, we will update the date above and, where
            practical, let you know in the app or by email. Continued use
            after a change takes effect means you accept the updated Terms.
          </p>
        </Section>

        <Section title="11. Contact">
          <p>
            Questions about these Terms can be sent to{" "}
            <a
              href="mailto:hello@relorum.com"
              className="text-foreground underline underline-offset-2 hover:text-muted-foreground"
            >
              hello@relorum.com
            </a>
            .
          </p>
        </Section>
      </div>
    </>
  );
}
