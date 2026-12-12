"use client";

import Image from "next/image";
import { motion, type Variants } from "motion/react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { MacWindow } from "./devices";
import {
  AccountsFeed,
  CategoryMix,
  Insight,
  LockScreen,
  MonthGlance,
  Notice,
  PhoneHome,
} from "./fragments";
import { DUSK_SKY } from "./landing";

const EASE = [0.16, 1, 0.3, 1] as const;
const ONCE = { once: true, amount: 0.3 } as const;

const REVEALS = {
  rise: { hidden: { opacity: 0, y: 28 }, shown: { opacity: 1, y: 0 } },
  settle: { hidden: { opacity: 0, scale: 0.96, y: 12 }, shown: { opacity: 1, scale: 1, y: 0 } },
} satisfies Record<string, Variants>;

function Reveal({
  as = "rise",
  delay = 0,
  className,
  children,
}: {
  as?: keyof typeof REVEALS;
  delay?: number;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <motion.div
      variants={REVEALS[as]}
      initial="hidden"
      whileInView="shown"
      viewport={ONCE}
      transition={{ duration: 1, delay, ease: EASE }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function QuietBody() {
  return (
    <div className="relative z-10 bg-background pt-16 text-foreground">
      <Chapter
        tint="#0A84FF"
        label="Accounts"
        title="All your banks. One list."
        body="Connect any bank in Europe, as many as you use. Payments abroad arrive converted, right next to the rest."
      >
        <MacWindow title="Relorum" className="mx-auto w-full max-w-sm">
          <AccountsFeed />
        </MacWindow>
      </Chapter>
      <Chapter
        flip
        tint="#30D158"
        label="Categories"
        title="Sorted better than your bank does it."
        body="Your bank's app files almost half of it under Other. Relorum gets it right, so you can finally see where the month went."
      >
        <CategoryMix />
      </Chapter>
      <Chapter
        tint="#FF9F0A"
        label="Subscriptions"
        title="Subscriptions find themselves."
        body="Connect once and Relorum lists what you already pay for. Before anything renews, it asks if you still want it."
      >
        <LockScreen className="mx-auto w-[270px]">
          <Notice
            title="Disney+ renews Friday"
            body="zł 37.99 from mBank ··4412. Still watching?"
            actions={[
              { label: "Cancel it", tone: "destructive" },
              { label: "Keep", tone: "default" },
            ]}
          />
        </LockScreen>
      </Chapter>
      <Chapter
        flip
        tint="#FF453A"
        label="Calendar"
        title="See the month before it happens."
        body="What leaves your account this month, and on which day. Plan around it instead of finding out."
      >
        <MonthGlance />
      </Chapter>
      <Chapter
        tint="#64D2FF"
        label="Insights · Coming soon"
        title="Notices what you don't."
        body="AI that reads your spending and points out what changed, in plain words."
      >
        <Insight />
      </Chapter>
      <Independent />
      <Closing />
    </div>
  );
}

function Chapter({
  tint,
  label,
  title,
  body,
  flip,
  children,
}: {
  tint: string;
  label: string;
  title: string;
  body: string;
  flip?: boolean;
  children: React.ReactNode;
}) {
  return (
    <section className="mx-auto grid max-w-4xl items-center gap-16 px-10 py-28 md:grid-cols-2">
      <Reveal className={cn(flip && "md:order-2")}>
        <p className="text-callout font-semibold" style={{ color: tint }}>
          {label}
        </p>
        <h3 className="mt-3 text-[40px] leading-[1.08] font-semibold tracking-[-0.03em] text-balance">{title}</h3>
        <p className="mt-5 max-w-sm text-body text-muted-foreground">{body}</p>
      </Reveal>
      <Reveal as="settle" delay={0.15} className={cn(flip && "md:order-1")}>
        {children}
      </Reveal>
    </section>
  );
}

function Independent() {
  return (
    <section className="mx-auto max-w-2xl px-10 py-36 text-center">
      <Reveal>
        <h3 className="text-[40px] leading-[1.08] font-semibold tracking-[-0.03em] text-balance">
          Your money, without the sales pitch.
        </h3>
        <p className="mx-auto mt-5 max-w-lg text-body text-muted-foreground">
          Your bank's app looks at your spending and sees its next loan offer. Relorum isn't tied to any bank and has
          nothing to sell you. It just shows you where your money goes.
        </p>
        <p className="mt-8 text-callout font-semibold">Independent. Made in Europe.</p>
      </Reveal>
    </section>
  );
}

function Closing() {
  return (
    <section className="relative isolate overflow-hidden px-10 pt-32 pb-10">
      <div
        className="absolute inset-0 -z-10 opacity-50"
        style={{
          background: DUSK_SKY,
          maskImage: "radial-gradient(60% 70% at 50% 100%, black, transparent)",
        }}
      />
      <Reveal className="mx-auto flex max-w-xl flex-col items-center text-center">
        <h2 className="text-[48px] leading-[1.05] font-semibold tracking-[-0.035em] text-balance">
          Stop paying for things you forgot.
        </h2>
        <p className="mt-4 text-body text-muted-foreground">
          Native apps for iPhone and Mac are on the way. Early access starts on the web.
        </p>
        <form
          onSubmit={(e) => e.preventDefault()}
          className="mt-10 flex w-full max-w-sm items-center gap-1 rounded-full bg-white/[0.06] p-1 ring-1 ring-white/12 backdrop-blur focus-within:ring-white/30"
        >
          <input
            type="email"
            placeholder="you@email.com"
            aria-label="Email"
            className="min-w-0 flex-1 bg-transparent px-4 text-callout outline-none placeholder:text-muted-foreground"
          />
          <Button type="submit" size="lg" className="rounded-full bg-white px-4 text-black hover:bg-white/90">
            Get early access
          </Button>
        </form>
        <p className="mt-3 text-footnote text-muted-foreground">One email when your spot opens. Nothing else.</p>
      </Reveal>

      {/* Devices rise out of the glow and are cut by the footer line. */}
      <Reveal as="settle" delay={0.1} className="relative mx-auto mt-20 h-[380px] max-w-3xl overflow-hidden">
        <MacWindow title="Relorum" className="absolute top-0 left-0 w-[86%]">
          <Image
            src="/screenshots/expenses.webp"
            alt="Relorum on Mac"
            width={2880}
            height={1800}
            className="block h-auto w-full"
          />
        </MacWindow>
        <PhoneHome className="absolute top-10 right-0 w-[220px]" />
      </Reveal>

      <footer className="mx-auto flex max-w-4xl justify-between border-t border-white/8 pt-6 text-footnote text-muted-foreground">
        <span>© 2026 Relorum</span>
        <span className="flex gap-5">
          <span>Terms</span>
          <span>Privacy</span>
          <span>hello@relorum.com</span>
        </span>
      </footer>
    </section>
  );
}
