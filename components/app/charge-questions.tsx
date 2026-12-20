"use client";

import { useState } from "react";
import { Check, CircleHelp, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { type ChargeQuestion, type Item, formatPrice, shortDate } from "@/lib/domain";
import { ruleAmount } from "@/lib/payee-text";
import { Notice } from "./item-notices";

// Charges from a followed payee the item won't take without a yes, one at
// a time, newest first. Each answer teaches the link.
export function ChargeQuestions({
  item,
  onAnswer,
  onUpdateRule,
}: {
  item: Item;
  onAnswer: (transactionId: string, belongs: boolean) => Promise<void>;
  onUpdateRule: (ruleId: string, edit: { askOutside: boolean }) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const question = item.questions[0];
  if (!question) return null;
  const rule = item.rules.find((r) => r.id === question.ruleId);
  const more = item.questions.length - 1;

  async function run(action: () => Promise<void>, done?: string) {
    setBusy(true);
    try {
      await action();
      if (done) toast.success(done);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't save your answer");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Notice
      icon={CircleHelp}
      tone="accent"
      title={`${question.payee} charged ${formatPrice(question.amount, question.currency)} on ${shortDate(question.date)}`}
      body={[ask(item), why(question, rule ? ruleAmount(rule) : null), more > 0 ? `${more} more after this.` : ""].filter(Boolean).join(" ")}
    >
      <Button size="sm" disabled={busy} onClick={() => run(() => onAnswer(question.transactionId, true), `Linked to ${item.name}`)}>
        <Check />
        Yes
      </Button>
      <Button size="sm" variant="outline" disabled={busy} onClick={() => run(() => onAnswer(question.transactionId, false))}>
        <X />
        No
      </Button>
      {question.reason === "amount" && rule && (
        <Button
          size="sm"
          variant="ghost"
          disabled={busy}
          className="text-muted-foreground"
          onClick={() => run(() => onUpdateRule(rule.id, { askOutside: false }), `Only ${ruleAmount(rule)} from ${question.payee} will link`)}
        >
          Don&apos;t ask about other amounts
        </Button>
      )}
    </Notice>
  );
}

const SAME: Record<Item["type"], string> = {
  subscription: "Is it this subscription?",
  obligation: "Is it this bill?",
  consumable: "Is it one of these?",
  durable: "Is it this?",
};

function ask(item: Item): string {
  const payees = item.rules.map((r) => r.payee.toLowerCase());
  return payees.includes(item.name.toLowerCase()) ? SAME[item.type] : `Is it for ${item.name}?`;
}

function why(question: ChargeQuestion, usual: string | null): string {
  switch (question.reason) {
    case "check":
      return `${question.payee} doesn't say what each payment is for, so Relorum asks. After three yeses in a row, they link on their own.`;
    case "amount":
      return usual ? `It's usually ${usual}. Yes teaches Relorum the new amount.` : "It's not the usual amount.";
    case "unusual":
      return "It's far from what this usually costs.";
  }
}
