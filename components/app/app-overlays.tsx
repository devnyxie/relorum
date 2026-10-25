"use client";

import { useAppState } from "@/lib/app-state";
import { usePrimaryCurrency } from "@/lib/auth-context";
import { useRetained } from "@/lib/use-retained";
import { AddItemModal } from "@/components/app/add-item/add-item-modal";
import { GoalDetailSheet } from "@/components/app/goal-detail-sheet";
import { ItemDetailDrawer } from "@/components/app/item-detail-drawer";
import { LogEventModal } from "@/components/app/log-event-modal";
import { NewGoalSheet } from "@/components/app/new-goal-sheet";

// The sheets any signed-in page can summon through app state. Mounted once
// per layout and toggled, so they keep their exit animations.
export function AppOverlays() {
  const {
    items,
    addOpen,
    presetSeriesId,
    closeAddItem,
    addItem,
    logModalItemId,
    setLogModalItemId,
    logReplacement,
    goals,
    addGoalOpen,
    viewingGoalId,
    closeGoalForm,
    createGoal,
    updateGoal,
    setGoalSchedule,
    pauseGoalSchedule,
    closeGoalDetail,
    contributeGoal,
    setGoalHoldings,
    completeGoal,
    reopenGoal,
    deleteGoal,
  } = useAppState();
  const currency = usePrimaryCurrency();
  const viewedGoal = useRetained(goals.find((g) => g.id === viewingGoalId));
  const loggedItem = useRetained(items.find((i) => i.id === logModalItemId));

  return (
    <>
      <ItemDetailDrawer />

      <AddItemModal open={addOpen} onClose={closeAddItem} onSave={addItem} initialSeriesId={presetSeriesId} />

      <NewGoalSheet open={addGoalOpen} onClose={closeGoalForm} onCreate={createGoal} onSetSchedule={setGoalSchedule} />

      <GoalDetailSheet
        open={viewingGoalId !== null}
        goal={viewedGoal}
        currency={currency}
        onClose={closeGoalDetail}
        onDeposit={contributeGoal}
        onSetHoldings={setGoalHoldings}
        onUpdate={updateGoal}
        onSetSchedule={setGoalSchedule}
        onPauseSchedule={pauseGoalSchedule}
        onComplete={completeGoal}
        onReopen={reopenGoal}
        onDelete={deleteGoal}
      />

      <LogEventModal
        open={logModalItemId !== null}
        item={loggedItem}
        onClose={() => setLogModalItemId(null)}
        onSave={(occurredAt) => {
          if (loggedItem) logReplacement(loggedItem.id, occurredAt);
          setLogModalItemId(null);
        }}
      />
    </>
  );
}
