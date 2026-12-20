import type { BankState } from "@/lib/use-bank-status";

export type SetupStepId = "profile" | "bank" | "recurring" | "wishlist" | "done";

// What the steps are derived from - real data, never stored wizard progress.
export interface SetupFacts {
  bankState: BankState;
  // Bank and manual accounts; null while they load.
  accountCount: number | null;
  wishCount: number;
}

interface SetupStep {
  id: SetupStepId;
  label: string;
  // Left out of the flow when false; recurring payments need a bank.
  available: (facts: SetupFacts) => boolean;
  // Whether the step's own action is done, so the footer offers Continue
  // rather than Skip for now.
  satisfied: (facts: SetupFacts) => boolean;
}

const always = () => true;

const STEPS: SetupStep[] = [
  { id: "profile", label: "Profile", available: always, satisfied: always },
  {
    id: "bank",
    label: "Accounts",
    available: always,
    satisfied: (f) => f.bankState === "connected" || (f.accountCount ?? 0) > 0,
  },
  {
    id: "recurring",
    label: "Recurring payments",
    // Kept while the bank status loads, so a bank's own step isn't skipped.
    available: (f) => f.bankState === "connected" || f.bankState === "loading",
    satisfied: always,
  },
  {
    id: "wishlist",
    label: "Wishlist",
    available: always,
    satisfied: (f) => f.wishCount > 0,
  },
  { id: "done", label: "Done", available: always, satisfied: always },
];

export function setupSteps(facts: SetupFacts): SetupStep[] {
  return STEPS.filter((s) => s.available(facts));
}

// The step a URL should show: itself when available, else the next one in
// order that is (an unknown id starts over).
export function resolveSetupStep(id: string | undefined, facts: SetupFacts): SetupStep {
  const steps = setupSteps(facts);
  const at = STEPS.findIndex((s) => s.id === id);
  if (at === -1) return steps[0];
  return STEPS.slice(at).find((s) => s.available(facts)) ?? steps[steps.length - 1];
}
