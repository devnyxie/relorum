"use client";

import { Plus } from "lucide-react";
import { CushionEditor } from "@/components/app/cushion-editor";
import { WishRow } from "@/components/app/wishlist/wish-parts";
import { Button } from "@/components/ui/button";
import { useAppState } from "@/lib/app-state";
import { usePrimaryCurrency } from "@/lib/auth-context";
import { StepCard, StepHeader, StepNote } from "./step-parts";

export function WishlistStep() {
  const { wishes, openAddWish, openWish, money, refreshMoney, bankState } = useAppState();
  const currency = usePrimaryCurrency();

  return (
    <>
      <StepHeader
        title="Something you want?"
        description="Add it to your wishlist to see when it fits what's free. Start saving for it and Relorum keeps that money out of what's free to spend."
      />
      <StepCard className="gap-3">
        {wishes.length > 0 && (
          <ul className="-mx-2 flex flex-col">
            {wishes.map((wish) => (
              <WishRow key={wish.id} wish={wish} onOpen={openWish} />
            ))}
          </ul>
        )}
        <Button variant={wishes.length > 0 ? "outline" : "default"} size="lg" className="self-start" onClick={openAddWish}>
          <Plus aria-hidden />
          {wishes.length > 0 ? "Add another" : "Add a wish"}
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
