"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, type Variants } from "motion/react";
import { useParams, useRouter } from "next/navigation";
import { ChevronLeft, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useAppState } from "@/lib/app-state";
import { completeSetup } from "@/lib/auth-api";
import { useAuth } from "@/lib/auth-context";
import { cn } from "@/lib/utils";
import { BankStep } from "./bank-step";
import { DoneStep } from "./done-step";
import { ProfileStep } from "./profile-step";
import { RecurringStep } from "./recurring-step";
import { WishlistStep } from "./wishlist-step";
import { resolveSetupStep, setupSteps, type SetupStepId } from "./setup-steps";

const STEP_CONTENT: Record<SetupStepId, React.ComponentType> = {
  profile: ProfileStep,
  bank: BankStep,
  recurring: RecurringStep,
  wishlist: WishlistStep,
  done: DoneStep,
};

// Critically damped: steps glide in without overshoot. Reduced motion drops
// the slide and keeps the fade (MotionConfig in AppProviders).
const SPRING = { type: "spring", bounce: 0, duration: 0.4 } as const;
const SLIDE = 32;
const stepVariants: Variants = {
  enter: (direction: number) => ({ x: direction * SLIDE, opacity: 0 }),
  center: { x: 0, opacity: 1 },
  exit: (direction: number) => ({ x: -direction * SLIDE, opacity: 0 }),
};

export function SetupWizard() {
  const params = useParams<{ step?: string[] }>();
  const requested = params.step?.[0];
  const router = useRouter();
  const { refresh } = useAuth();
  const { bankState, wishes, accounts, accountsLoading } = useAppState();
  const facts = { bankState, accountCount: accountsLoading ? null : accounts.length, wishCount: wishes.length };
  const steps = setupSteps(facts);
  const step = resolveSetupStep(requested, facts);
  const index = steps.findIndex((s) => s.id === step.id);
  const Content = STEP_CONTENT[step.id];

  // Unknown or unavailable steps settle on the one actually shown.
  useEffect(() => {
    if (requested !== step.id) router.replace(`/setup/${step.id}`);
  }, [requested, step.id, router]);

  // Which way the steps slide follows the move itself, browser back included.
  const [travel, setTravel] = useState({ index, direction: 1 });
  if (travel.index !== index) setTravel({ index, direction: index > travel.index ? 1 : -1 });

  const scroller = useRef<HTMLElement>(null);
  useEffect(() => {
    scroller.current?.scrollTo({ top: 0 });
  }, [step.id]);

  // Reaching the last step is finishing: leaving from there must not start
  // the wizard over. The user is refreshed only on the way out, since a
  // finished user is sent away from /setup.
  useEffect(() => {
    if (step.id === "done") completeSetup().catch(() => {});
  }, [step.id]);

  const [finishing, setFinishing] = useState(false);
  // Finishing and skipping are the same: the account counts as set up.
  async function finish() {
    setFinishing(true);
    try {
      await completeSetup();
      await refresh();
      router.replace("/");
    } catch {
      toast.error("Couldn't finish setup. Try again.");
      setFinishing(false);
    }
  }

  const go = (to: number) => router.push(`/setup/${steps[to].id}`);
  const isDone = step.id === "done";
  const progress = steps.filter((s) => s.id !== "done");

  return (
    <div className="flex h-dvh flex-col bg-background text-foreground">
      <header className="grid h-14 shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-3 px-4 md:px-6">
        <span className="text-callout font-semibold tracking-tight">Relorum</span>
        <StepProgress
          labels={progress.map((s) => s.label)}
          current={isDone ? progress.length : index}
          settled={bankState !== "loading" && !accountsLoading}
        />
        <div className="justify-self-end">
          {!isDone && (
            <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={finish} disabled={finishing}>
              Skip setup
            </Button>
          )}
        </div>
      </header>

      <main ref={scroller} className="relative min-h-0 flex-1 overflow-x-hidden overflow-y-auto">
        <AnimatePresence mode="popLayout" initial={false} custom={travel.direction}>
          <motion.div
            key={step.id}
            custom={travel.direction}
            variants={stepVariants}
            initial="enter"
            animate="center"
            exit="exit"
            transition={SPRING}
            className="mx-auto flex w-full max-w-xl flex-col gap-6 px-4 pb-10 pt-6 md:pt-14"
          >
            <Content />
          </motion.div>
        </AnimatePresence>
      </main>

      <footer className="shrink-0 border-t border-border/60 bg-background pb-[env(safe-area-inset-bottom)]">
        <div className="mx-auto flex h-16 w-full max-w-xl items-center justify-between gap-3 px-4">
          {index > 0 ? (
            <Button variant="ghost" size="lg" onClick={() => go(index - 1)} disabled={finishing}>
              <ChevronLeft aria-hidden />
              Back
            </Button>
          ) : (
            <span />
          )}
          {isDone ? (
            <Button size="lg" onClick={finish} disabled={finishing}>
              {finishing && <Loader2 className="animate-spin" aria-hidden />}
              Go to Relorum
            </Button>
          ) : step.satisfied(facts) ? (
            <Button size="lg" onClick={() => go(index + 1)}>
              Continue
            </Button>
          ) : (
            <Button variant="secondary" size="lg" onClick={() => go(index + 1)}>
              Skip for now
            </Button>
          )}
        </div>
      </footer>
    </div>
  );
}

// One capsule per step; the current one stretches. Held invisible until the
// bank status loads, since that decides whether a bank-only step appears.
function StepProgress({ labels, current, settled }: { labels: string[]; current: number; settled: boolean }) {
  return (
    <ol
      aria-label="Setup progress"
      className={cn("flex items-center gap-1.5 transition-opacity duration-300", !settled && "opacity-0")}
    >
      {labels.map((label, i) => (
        <li key={label} aria-current={i === current ? "step" : undefined} className="flex">
          <motion.span
            className={cn(
              "block h-1.5 rounded-full transition-colors duration-300",
              i < current ? "bg-foreground/55" : i === current ? "bg-foreground" : "bg-foreground/15",
            )}
            initial={false}
            animate={{ width: i === current ? 24 : 8 }}
            transition={SPRING}
          />
          <span className="sr-only">
            {label}
            {i < current ? ", done" : i === current ? ", current step" : ""}
          </span>
        </li>
      ))}
    </ol>
  );
}
