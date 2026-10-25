"use client";

import { Plus } from "lucide-react";
import { CushionEditor } from "@/components/app/cushion-editor";
import { GoalRow } from "@/components/app/goal-row";
import { Button } from "@/components/ui/button";
import { useAppState } from "@/lib/app-state";
import { usePrimaryCurrency } from "@/lib/auth-context";
import { StepCard, StepHeader, StepNote } from "./step-parts";

export function GoalsStep() {
  const { goals, openAddGoal, openGoalDetail, money, refreshMoney, bankState } = useAppState();
  const currency = usePrimaryCurrency();

  return (
    <>
      <StepHeader
        title="Save toward something"
        description="Add a goal and Relorum keeps that money out of what's free to spend, so you see what's really left."
      />
      <StepCard className="gap-3">
        {goals.length > 0 && (
          <ul className="-mx-2 flex flex-col">
            {goals.map((goal) => (
              <GoalRow key={goal.id} goal={goal} detailed={false} onOpen={openGoalDetail} />
            ))}
          </ul>
        )}
        <Button variant={goals.length > 0 ? "outline" : "default"} size="lg" className="self-start" onClick={openAddGoal}>
          <Plus aria-hidden />
          {goals.length > 0 ? "Add another goal" : "Add a goal"}
        </Button>
      </StepCard>

      {money?.flexible ? (
        <StepCard>
          <CushionEditor flexible={money.flexible} currency={currency} onSaved={refreshMoney} />
        </StepCard>
      ) : (
        bankState === "connected" && (
          <StepNote>
            Once there are a couple of weeks of bank history, you can also set a safety cushion: money kept back in
            case a month costs more. You&apos;ll find it under Expenses → Flexible.
          </StepNote>
        )
      )}
    </>
  );
}
