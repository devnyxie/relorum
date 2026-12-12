import { Camera, Car, Flashlight, Package, ShoppingBasket, Sparkles, Tv, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { IPhone } from "./devices";
import { DUSK_SKY } from "./landing";

// Every free-standing fragment shares this surface, so they read as one app.
export const GLASS = "rounded-[22px] bg-white/[0.08] ring-1 ring-white/10 backdrop-blur-xl";

export function AppGlyph({ className }: { className?: string }) {
  return (
    <span
      className={cn("flex shrink-0 items-center justify-center rounded-[10px]", className)}
      style={{ background: DUSK_SKY }}
    >
      <span className="size-[45%] rounded-full border-2 border-white border-r-transparent" />
    </span>
  );
}

function Glyph({ color, Icon }: { color: string; Icon: LucideIcon }) {
  return (
    <span className="flex size-8 shrink-0 items-center justify-center rounded-[9px]" style={{ background: color }}>
      <Icon className="size-4 text-white" strokeWidth={2.25} />
    </span>
  );
}

const ACTION_TONE = {
  default: "font-semibold",
  muted: "text-white/60",
  destructive: "text-[#FF453A]",
};

// An expanded iOS notification with its action row.
export function Notice({
  title,
  body,
  actions,
}: {
  title: string;
  body: string;
  actions: { label: string; tone: keyof typeof ACTION_TONE }[];
}) {
  return (
    <div className="relative">
      <div className="absolute inset-x-4 -top-2 h-12 rounded-[20px] bg-black/15 ring-1 ring-white/10" />
      <div className="relative overflow-hidden rounded-[20px] bg-black/35 text-white ring-1 ring-white/15 backdrop-blur-2xl">
        <div className="flex gap-2.5 p-3">
          <AppGlyph className="size-8 rounded-[8px]" />
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-footnote font-semibold">{title}</span>
              <span className="text-caption2 text-white/60">now</span>
            </div>
            <p className="text-footnote leading-snug text-white/75">{body}</p>
          </div>
        </div>
        <div className="grid grid-cols-2 divide-x divide-white/15 border-t border-white/15 text-footnote">
          {actions.map((a) => (
            <span key={a.label} className={cn("py-2.5 text-center", ACTION_TONE[a.tone])}>
              {a.label}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

export function LockScreen({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <IPhone wallpaper={DUSK_SKY} className={className}>
      <div className="mt-5 text-center text-white">
        <p className="text-footnote font-medium text-white/85">Thursday 5 November</p>
        <p className="text-[68px] leading-none font-semibold tracking-tight">9:41</p>
      </div>
      <div className="mt-auto px-2.5 pb-24">{children}</div>
      <div className="absolute inset-x-9 bottom-9 flex justify-between">
        {[Flashlight, Camera].map((Icon, i) => (
          <span key={i} className="flex size-10 items-center justify-center rounded-full bg-black/25 backdrop-blur">
            <Icon className="size-4 text-white" />
          </span>
        ))}
      </div>
    </IPhone>
  );
}

const FEED: { name: string; source: string; amount: string; converted?: string; color: string; Icon: LucideIcon }[] = [
  { name: "Żabka", source: "mBank ··4412", amount: "zł 23.40", color: "#30D158", Icon: ShoppingBasket },
  { name: "Uber", source: "Revolut ··0917", amount: "€ 8.40", converted: "zł 36.10", color: "#636366", Icon: Car },
  { name: "Allegro", source: "PKO BP ··2205", amount: "zł 129.99", color: "#FF9F0A", Icon: Package },
  { name: "Netflix", source: "ING ··7731", amount: "zł 60.00", color: "#FF453A", Icon: Tv },
];

export function AccountsFeed() {
  return (
    <div className="text-foreground">
      <div className="flex items-baseline justify-between px-4 pt-4 pb-2">
        <span className="text-callout font-semibold">Today</span>
        <span className="text-footnote text-muted-foreground">4 banks · 6 cards</span>
      </div>
      <ul className="divide-y divide-white/8 pb-1">
        {FEED.map((r) => (
          <li key={r.name} className="flex items-center gap-3 px-4 py-2.5">
            <Glyph color={r.color} Icon={r.Icon} />
            <span className="min-w-0 flex-1">
              <span className="block text-callout">{r.name}</span>
              <span className="block text-footnote text-muted-foreground">{r.source}</span>
            </span>
            <span className="text-right tabular-nums">
              <span className="block text-callout">{r.amount}</span>
              {r.converted && <span className="block text-footnote text-muted-foreground">≈ {r.converted}</span>}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

type Slice = { label: string; share: number; color: string };

const BANK_MIX: Slice[] = [
  { label: "Other", share: 46, color: "#48484A" },
  { label: "Shopping", share: 30, color: "#FF9F0A" },
  { label: "Food", share: 24, color: "#30D158" },
];

const RELORUM_MIX: Slice[] = [
  { label: "Bills", share: 34, color: "#FF375F" },
  { label: "Groceries", share: 20, color: "#30D158" },
  { label: "Shopping", share: 18, color: "#BF5AF2" },
  { label: "Dining", share: 14, color: "#FF9F0A" },
  { label: "Transport", share: 10, color: "#0A84FF" },
  { label: "Other", share: 4, color: "#48484A" },
];

function MixRow({ title, total, slices }: { title: string; total: string; slices: Slice[] }) {
  return (
    <div>
      <div className="flex items-baseline justify-between">
        <span className="text-footnote font-semibold">{title}</span>
        <span className="text-footnote text-muted-foreground tabular-nums">{total}</span>
      </div>
      <div className="mt-2 flex h-2.5 gap-0.5 overflow-hidden rounded-full">
        {slices.map((s) => (
          <span key={s.label} style={{ width: `${s.share}%`, background: s.color }} />
        ))}
      </div>
      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-caption2 text-muted-foreground">
        {slices.map((s) => (
          <span key={s.label} className="flex items-center gap-1">
            <span className="size-1.5 rounded-full" style={{ background: s.color }} />
            {s.label} {s.share}%
          </span>
        ))}
      </div>
    </div>
  );
}

export function CategoryMix() {
  return (
    <div className={cn("mx-auto w-full max-w-sm space-y-6 p-5", GLASS)}>
      <MixRow title="Your bank's app" total="October" slices={BANK_MIX} />
      <MixRow title="Relorum" total="October" slices={RELORUM_MIX} />
    </div>
  );
}

// November 2026 starts on a Sunday; Monday-first grid.
const LEADING_BLANKS = 6;
const BILL_DAYS: Record<number, string> = { 7: "#FF453A", 10: "#0A84FF", 15: "#FF9F0A", 22: "#30D158", 28: "#64D2FF" };
const SELECTED = 10;
const SELECTED_BILLS = [
  { name: "Rent", amount: "zł 3,200.00" },
  { name: "Orange Fibre", amount: "zł 79.00" },
];

export function MonthGlance() {
  return (
    <div className={cn("mx-auto w-full max-w-sm p-4", GLASS)}>
      <div className="flex items-baseline justify-between">
        <span className="text-callout font-semibold">November</span>
        <span className="text-footnote text-muted-foreground">zł 3,612 due</span>
      </div>
      <div className="mt-3 grid grid-cols-7 gap-y-1 text-center">
        {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => (
          <span key={i} className="pb-1 text-caption2 text-muted-foreground">
            {d}
          </span>
        ))}
        {Array.from({ length: LEADING_BLANKS }, (_, i) => (
          <span key={`b${i}`} />
        ))}
        {Array.from({ length: 30 }, (_, i) => {
          const day = i + 1;
          const dot = BILL_DAYS[day];
          return (
            <span key={day} className="flex flex-col items-center gap-0.5 py-0.5">
              <span
                className={cn(
                  "flex size-7 items-center justify-center rounded-full text-footnote tabular-nums",
                  day === SELECTED ? "bg-white font-semibold text-black" : dot ? "text-foreground" : "text-muted-foreground",
                )}
              >
                {day}
              </span>
              <span className="size-1 rounded-full" style={{ background: dot && day !== SELECTED ? dot : "transparent" }} />
            </span>
          );
        })}
      </div>
      <div className="mt-3 border-t border-white/10 pt-3">
        <p className="text-footnote text-muted-foreground">Tuesday 10</p>
        {SELECTED_BILLS.map((b) => (
          <div key={b.name} className="mt-1.5 flex justify-between text-callout">
            <span>{b.name}</span>
            <span className="tabular-nums">{b.amount}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function Insight() {
  return (
    <div className={cn("mx-auto w-full max-w-sm p-4", GLASS)}>
      <div className="flex items-center gap-2 text-footnote font-semibold text-[#64D2FF]">
        <Sparkles className="size-3.5" />
        Insight
      </div>
      <p className="mt-2 text-callout">
        You've spent zł 412 on food delivery this month, about twice your usual. Most of it after 10pm.
      </p>
      <div className="mt-4 space-y-2 text-footnote text-muted-foreground tabular-nums">
        {[
          { label: "Usual", amount: "zł 205", share: 50, color: "rgb(255 255 255 / .2)" },
          { label: "November", amount: "zł 412", share: 100, color: "#64D2FF" },
        ].map((r) => (
          <div key={r.label} className="flex items-center gap-3">
            <span className="w-16">{r.label}</span>
            <span className="h-1.5 flex-1">
              <span className="block h-full rounded-full" style={{ width: `${r.share}%`, background: r.color }} />
            </span>
            <span className="w-12 text-right">{r.amount}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

// The app's home on a phone, for the native-apps close.
export function PhoneHome({ className }: { className?: string }) {
  return (
    <IPhone className={className}>
      <div className="px-4 pt-2 text-foreground">
        <p className="text-[24px] font-bold tracking-tight">Overview</p>
        <div className={cn("mt-3 p-3.5", GLASS, "rounded-2xl")}>
          <p className="text-caption2 font-medium tracking-wide text-muted-foreground uppercase">Balance</p>
          <p className="mt-1 text-[22px] font-semibold tracking-tight tabular-nums">zł 10,716.66</p>
        </div>
        <p className="mt-4 mb-1.5 text-footnote text-muted-foreground">Coming up</p>
        <div className={cn("divide-y divide-white/8", GLASS, "rounded-2xl")}>
          {[
            { name: "Disney+", when: "Fri", amount: "zł 37.99" },
            { name: "Rent", when: "Tue", amount: "zł 3,200" },
            { name: "Orange Fibre", when: "Tue", amount: "zł 79" },
          ].map((b) => (
            <div key={b.name} className="flex items-center justify-between px-3.5 py-2.5 text-footnote">
              <span>
                {b.name} <span className="text-muted-foreground">· {b.when}</span>
              </span>
              <span className="tabular-nums">{b.amount}</span>
            </div>
          ))}
        </div>
      </div>
    </IPhone>
  );
}
