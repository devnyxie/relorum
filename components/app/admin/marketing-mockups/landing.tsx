import Image from "next/image";
import { ArrowRight, CalendarDays, Landmark } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

// One layout, two skins: the reference's mono/square look, or Relorum's own
// type scale, tokens and radii.
export type LandingLook = "reference" | "relorum";

type Skin = {
  root: string;
  surface: string;
  fine: string;
  display: string;
  title: string;
  lead: string;
  muted: string;
  nav: string;
  shot: string;
  bankGrid: string;
  bankCell: (i: number) => string;
  card: string;
  cardTitle: string;
  cardBody: string;
  label: string;
  plate: string;
  dashed: string;
  day: string;
  cancel: string;
  keep: string;
  cta: (children: React.ReactNode, tone?: "solid" | "ghost") => React.ReactNode;
};

const SKINS: Record<LandingLook, Skin> = {
  reference: {
    root: "rounded-2xl font-mono bg-[#161618] text-white ring-1 ring-white/10",
    surface: "bg-[#161618]",
    fine: "text-[11px]",
    display: "text-[52px] leading-[1.02] font-medium tracking-[-0.04em]",
    title: "text-[34px] font-medium tracking-[-0.03em]",
    lead: "text-[13px] leading-relaxed",
    muted: "text-white/45",
    nav: "text-[13px]",
    shot: "rounded-t-xl ring-1 ring-white/15",
    bankGrid: "grid-cols-4 border-x border-white/8",
    bankCell: (i) =>
      cn(
        "h-20 text-[17px] font-semibold tracking-tight text-white/35",
        i % 4 !== 3 && "border-r border-white/8",
        i < 4 && "border-b border-white/8",
      ),
    card: "border border-white/10 bg-white/[0.015]",
    cardTitle: "text-[15px]",
    cardBody: "text-[12.5px] leading-relaxed text-white/40",
    label: "text-[10px]",
    plate: "border border-white/20 bg-white/[0.04]",
    dashed: "border border-dashed border-white/25",
    day: "border border-white/12",
    cancel: "border border-red-500/50 bg-red-500/20 text-red-300",
    keep: "border border-green-500/50 bg-green-500/20 text-green-300",
    cta: (children, tone = "solid") => (
      <span
        className={cn(
          "inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-[13px]",
          tone === "solid" ? "bg-white text-black" : "ring-1 ring-white/50",
        )}
      >
        {children}
      </span>
    ),
  },
  relorum: {
    root: "rounded-3xl font-sans bg-background text-foreground ring-1 ring-border",
    surface: "bg-background",
    fine: "text-footnote",
    display: "text-[56px] leading-[1.04] font-semibold tracking-[-0.035em]",
    title: "text-[36px] leading-tight font-semibold tracking-[-0.025em]",
    lead: "text-body",
    muted: "text-muted-foreground",
    nav: "text-callout",
    shot: "rounded-t-2xl ring-1 ring-white/15",
    bankGrid: "grid-cols-4 gap-2 py-2",
    bankCell: () => "h-16 rounded-2xl bg-card text-headline font-semibold tracking-tight text-muted-foreground ring-1 ring-border",
    card: "rounded-2xl bg-card ring-1 ring-border",
    cardTitle: "text-headline font-semibold",
    cardBody: "text-callout text-muted-foreground",
    label: "text-caption2 font-medium tracking-wide uppercase",
    plate: "rounded-2xl bg-white/[0.06] ring-1 ring-white/15",
    dashed: "rounded-xl border border-dashed border-white/25",
    day: "rounded-md ring-1 ring-white/12",
    cancel: "rounded-xl bg-[#FF453A]/20 text-[#FF453A]",
    keep: "rounded-xl bg-[#30D158]/20 text-[#30D158]",
    cta: (children, tone = "solid") => (
      <Button
        size="lg"
        variant={tone === "solid" ? "default" : "outline"}
        className={cn(
          "rounded-full px-4",
          tone === "solid" ? "bg-white text-black hover:bg-white/90" : "border-white/40 bg-white/10 text-white backdrop-blur",
        )}
      >
        {children}
      </Button>
    ),
  },
};

export const DUSK_SKY =
  "radial-gradient(60% 70% at 15% 30%, #8f95e6 0%, transparent 60%), radial-gradient(45% 60% at 58% 35%, #f4b7a8 0%, transparent 65%), radial-gradient(50% 60% at 40% 10%, #e9e3f5 0%, transparent 70%), linear-gradient(100deg, #6b6fc9 0%, #b9a6dc 35%, #3a3f7a 75%, #0d1330 100%)";

const GRAIN =
  "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='3' stitchTiles='stitch'/></filter><rect width='100%' height='100%' filter='url(%23n)' opacity='.55'/></svg>\")";

const HATCH = "repeating-linear-gradient(135deg, rgb(255 255 255 / .06) 0 1px, transparent 1px 7px)";

const BANKS = ["PKO BP", "mBank", "ING", "Santander", "Revolut", "Millennium", "Pekao", "Wise"];

const ACCENT = "#BF5AF2";

// The Dusk hero is shared by every version; what follows it is the variable.
export function LandingFrame({ look, children }: { look: LandingLook; children: React.ReactNode }) {
  const s = SKINS[look];
  return (
    <div className={cn("overflow-hidden text-white", s.root)}>
      <Hero s={s} />
      {children}
    </div>
  );
}

export function ShowcaseBody({ look }: { look: LandingLook }) {
  const s = SKINS[look];
  return (
    <>
      <Banks s={s} />
      <Section s={s} />
      <Features s={s} />
      <Closing s={s} />
    </>
  );
}


function Hero({ s }: { s: Skin }) {
  return (
    <section className="relative isolate overflow-hidden" style={{ background: DUSK_SKY }}>
      <div className="pointer-events-none absolute inset-0 -z-10 mix-blend-overlay" style={{ backgroundImage: GRAIN }} />
      <nav className={cn("mx-auto flex max-w-5xl items-center justify-between px-10 pt-7", s.nav)}>
        <div className="flex items-center gap-12">
          <span className="flex items-center gap-2 font-medium text-black/85">
            <span className="size-4 rounded-full border-2 border-current border-r-transparent" />
            Relorum
          </span>
          <div className="flex gap-7 text-black/65">
            <span>Features</span>
            <span>Pricing</span>
            <span>Roadmap</span>
            <span>Blog</span>
          </div>
        </div>
        <div className="flex gap-1.5">
          {s.cta("Log in", "ghost")}
          {s.cta("Join waitlist")}
        </div>
      </nav>

      <div className="mx-auto max-w-5xl px-10 pt-24">
        <h1 className={cn("text-balance text-black/90", s.display)}>
          Every bank, every bill.
          <br />
          One place.
        </h1>
        <p className={cn("mt-4 mb-6 max-w-sm text-black/70", s.lead)}>
          Your accounts and cards, sorted properly. Subscriptions and bills found for you and flagged before they charge.
        </p>
        {s.cta(
          <>
            Get early access <ArrowRight className="size-3.5" />
          </>,
        )}
      </div>

      <div className="mx-auto mt-16 max-w-4xl px-10">
        <div className={cn("-mb-24 overflow-hidden shadow-2xl shadow-black/50", s.shot)}>
          <Image
            src="/screenshots/expenses.webp"
            alt="Relorum Expenses"
            width={2880}
            height={1800}
            className="block h-auto w-full"
          />
        </div>
      </div>
    </section>
  );
}

function Banks({ s }: { s: Skin }) {
  return (
    <section className={cn("relative z-10", s.surface)}>
      <div className="h-8 border-y border-white/8" style={{ backgroundImage: HATCH }} />
      <div className={cn("mx-auto grid max-w-4xl", s.bankGrid)}>
        {BANKS.map((b, i) => (
          <div key={b} className={cn("flex items-center justify-center gap-2", s.bankCell(i))}>
            <Landmark className="size-4" />
            {b}
          </div>
        ))}
      </div>
      <div className="h-8 border-y border-white/8" style={{ backgroundImage: HATCH }} />
    </section>
  );
}

function Section({ s }: { s: Skin }) {
  return (
    <section className="border-b border-white/8 px-10 py-16 text-center">
      <h2 className={s.title}>Every bill, before it bites</h2>
      <p className={cn("mx-auto mt-3 mb-6 max-w-md", s.lead, s.muted)}>
        Relorum reads your bank, finds what repeats, and tells you before it charges. Not after.
      </p>
      {s.cta(
        <>
          See how it works <ArrowRight className="size-3.5" />
        </>,
      )}
    </section>
  );
}

// Tilted plane: the reference's isometric "object on a desk" look, in plain CSS.
function Iso({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex h-56 items-center justify-center overflow-hidden [perspective:900px]">
      <div className="relative" style={{ transform: "rotateX(55deg) rotateZ(-38deg)", transformStyle: "preserve-3d" }}>
        {children}
      </div>
    </div>
  );
}

function FeatureCard({
  s,
  title,
  body,
  className,
  children,
}: {
  s: Skin;
  title: string;
  body: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn("flex flex-col overflow-hidden", s.card, className)}>
      {children}
      <div className="px-6 pt-2 pb-7">
        <h3 className={s.cardTitle}>{title}</h3>
        <p className={cn("mt-2", s.cardBody)}>{body}</p>
      </div>
    </div>
  );
}

function Features({ s }: { s: Skin }) {
  return (
    <section className="mx-auto grid max-w-4xl grid-cols-5 gap-3 px-10 py-12">
      <FeatureCard
        s={s}
        className="col-span-2"
        title="It notices for you"
        body="New subscription on your statement? Relorum picks it up and starts tracking."
      >
        <Iso>
          <div className={cn("w-44 p-3 text-white/45", s.label, s.dashed)}>Card charge · zł 49.99</div>
          <div className={cn("mx-auto my-3 flex size-14 items-center justify-center", s.plate)}>
            <span className="size-5 rounded-full border-2 border-white border-r-transparent" />
          </div>
          <div className={cn("w-44 p-3", s.label, s.dashed)} style={{ color: ACCENT }}>
            Tracked · monthly
          </div>
        </Iso>
      </FeatureCard>

      <FeatureCard
        s={s}
        className="col-span-3"
        title="Cancel before it renews"
        body="Every renewal lands with a nudge, a few days early. Keep it or drop it — one tap."
      >
        <Iso>
          <div className={cn("w-80 p-4", s.plate)}>
            <div className="text-[13px]">Disney+ renews Friday</div>
            <div className="mt-1 text-[10px] text-white/45">zł 37.99 · charged to mBank ··4412</div>
            <div className="mt-4 grid grid-cols-2 gap-2 text-[11px]">
              <span className={cn("py-2 text-center", s.cancel)}>Cancel</span>
              <span className={cn("py-2 text-center", s.keep)}>Keep</span>
            </div>
          </div>
        </Iso>
      </FeatureCard>

      <FeatureCard
        s={s}
        className="col-span-3"
        title="A calendar of everything that's due"
        body="Rent, internet, insurance, that yearly domain. One month, no surprises."
      >
        <Iso>
          <div className="grid grid-cols-7 gap-1">
            {Array.from({ length: 21 }, (_, i) => (
              <div
                key={i}
                className={cn("flex size-9 items-start justify-start p-1 text-[8px] text-white/35", s.day)}
                style={[3, 9, 10, 17].includes(i) ? { background: `${ACCENT}33`, borderColor: ACCENT, color: "white" } : undefined}
              >
                {i + 1}
              </div>
            ))}
          </div>
        </Iso>
      </FeatureCard>

      <FeatureCard
        s={s}
        className="col-span-2"
        title="Know what's actually free"
        body="Flexible: what's left after every bill until payday. Spend it without guessing."
      >
        <div className="flex h-56 flex-col items-center justify-center gap-2">
          <CalendarDays className="size-5 text-white/30" />
          <span className="text-[40px] font-medium tracking-[-0.04em] tabular-nums">zł 1,240</span>
          <span className={cn(s.label, "text-white/40")}>free until the 28th</span>
        </div>
      </FeatureCard>
    </section>
  );
}

function Closing({ s }: { s: Skin }) {
  return (
    <section className="relative isolate overflow-hidden px-10 py-24 text-center">
      <div
        className="absolute inset-0 -z-10 opacity-60"
        style={{ background: DUSK_SKY, maskImage: "linear-gradient(to top, black, transparent)" }}
      />
      <h2 className={cn("mb-6", s.title)}>Stop paying for things you forgot.</h2>
      {s.cta(
        <>
          Join the waitlist <ArrowRight className="size-3.5" />
        </>,
      )}
      <div className={cn("mt-20 flex justify-between text-white/35", s.fine)}>
        <span>relorum.com</span>
        <span className="flex gap-4">
          <span>Terms</span>
          <span>Privacy</span>
          <span>hello@relorum.com</span>
        </span>
      </div>
    </section>
  );
}
