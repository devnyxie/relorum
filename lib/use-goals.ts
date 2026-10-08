"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { useAuth } from "./auth-context";
import {
  adjustGoalProgress as apiAdjustGoalProgress,
  contributeGoal as apiContributeGoal,
  completeGoal as apiCompleteGoal,
  createGoal as apiCreateGoal,
  deleteGoal as apiDeleteGoal,
  getGoals,
  pauseGoalSchedule as apiPauseGoalSchedule,
  reopenGoal as apiReopenGoal,
  setGoalSchedule as apiSetGoalSchedule,
  updateGoal as apiUpdateGoal,
  type Goal,
  type NeedsConfirmation,
} from "./goals-api";

export function useGoals() {
  const { user } = useAuth();
  const [goals, setGoals] = useState<Goal[]>([]);
  // Starts true, not false - same reasoning as use-items.ts's `loading`:
  // the effect below early-returns without touching this while auth is
  // still resolving, so starting at false would let a widget briefly show
  // its real empty state before the fetch has even started.
  const [loading, setLoading] = useState(true);
  // One shared create-goal modal instance, openable from anywhere (the
  // Home widget, the Expenses "safe to spend" hint, the Goals page) -
  // there's no edit-mode counterpart (see new-goal-sheet.tsx's own
  // comment): an existing goal is edited inline in its detail sheet, the
  // same "no separate edit modal" rule items already follow.
  const [addOpen, setAddOpen] = useState(false);
  // Viewing a goal's detail (progress, deposit, history, inline editing)
  // - same split as items' /tracked/[id] page vs. its edit affordances
  // within that page.
  const [viewingGoalId, setViewingGoalId] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!user) {
      setGoals([]);
      return;
    }
    setLoading(true);
    try {
      setGoals(await getGoals());
    } catch {
      // Not yet signed in / bank sync not configured - leave goals empty
      // rather than erroring the page.
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  function replaceGoal(updated: Goal) {
    setGoals((prev) => {
      const exists = prev.some((g) => g.id === updated.id);
      return exists ? prev.map((g) => (g.id === updated.id ? updated : g)) : [...prev, updated];
    });
  }

  const openAddGoal = useCallback(() => {
    setAddOpen(true);
  }, []);

  const closeGoalForm = useCallback(() => {
    setAddOpen(false);
  }, []);

  const openGoalDetail = useCallback((goalId: string) => {
    setViewingGoalId(goalId);
  }, []);

  const closeGoalDetail = useCallback(() => {
    setViewingGoalId(null);
  }, []);

  // Returns the created goal so the caller (the form modal) can chain a
  // setGoalSchedule call onto its id in the same "create" step, without
  // guessing which entry in a list is the new one.
  const createGoal = useCallback(
    async (input: Parameters<typeof apiCreateGoal>[0]) => {
      const created = await apiCreateGoal(input);
      replaceGoal(created);
      closeGoalForm();
      toast.success("Goal created");
      return created;
    },
    [closeGoalForm],
  );

  // Called directly by each inline editor in goal-detail-sheet.tsx now
  // (name, target+date, icon), not funneled through a form's Save button -
  // same silent-on-success, toast-on-failure shape as use-items.ts's own
  // updateItem, since a routine inline edit's feedback is the value
  // updating in place, not a toast on top of it (apple-design: reserve
  // toasts for moments that need one).
  const updateGoal = useCallback(async (id: string, input: Parameters<typeof apiUpdateGoal>[1]) => {
    try {
      replaceGoal(await apiUpdateGoal(id, input));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't update goal");
    }
  }, []);

  const deleteGoal = useCallback(async (id: string) => {
    try {
      setGoals(await apiDeleteGoal(id));
    } catch {
      toast.error("Couldn't delete goal");
    }
  }, []);

  // Doesn't self-toast/swallow the "needs confirmation" case the way the
  // other actions below do - the caller (GoalRow, which already owns a
  // useConfirm() dialog for delete) needs the raw result back so it can
  // show that confirmation itself, then retry with force:true. Real
  // errors still throw.
  const contributeGoal = useCallback(
    async (id: string, amount: number, force = false): Promise<Goal | NeedsConfirmation> => {
      const result = await apiContributeGoal(id, amount, force);
      if ("needsConfirmation" in result) return result;
      replaceGoal(result);
      toast.success("Deposit added");
      return result;
    },
    [],
  );

  // Same "return the raw result, don't self-toast the needs-confirmation
  // case" shape as contributeGoal above, for the same reason - the caller
  // (GoalDetailSheet) already owns the confirm() dialog for this.
  const adjustGoalProgress = useCallback(
    async (id: string, progress: number, force = false): Promise<Goal | NeedsConfirmation> => {
      const result = await apiAdjustGoalProgress(id, progress, force);
      if ("needsConfirmation" in result) return result;
      replaceGoal(result);
      toast.success("Goal corrected");
      return result;
    },
    [],
  );

  const setGoalSchedule = useCallback(
    async (id: string, input: Parameters<typeof apiSetGoalSchedule>[1]) => {
      const updated = await apiSetGoalSchedule(id, input);
      replaceGoal(updated);
      return updated;
    },
    [],
  );

  const pauseGoalSchedule = useCallback(async (id: string) => {
    try {
      replaceGoal(await apiPauseGoalSchedule(id));
    } catch {
      toast.error("Couldn't pause auto-save");
    }
  }, []);

  const completeGoal = useCallback(async (id: string) => {
    try {
      replaceGoal(await apiCompleteGoal(id));
      toast.success("Goal marked done");
    } catch {
      toast.error("Couldn't complete goal");
    }
  }, []);

  const reopenGoal = useCallback(async (id: string) => {
    try {
      replaceGoal(await apiReopenGoal(id));
      toast.success("Goal reopened");
    } catch {
      toast.error("Couldn't reopen goal");
    }
  }, []);

  // A deleted upload: the server already put its goals back on their automatic icon.
  const applyCustomIconDeleteToGoals = useCallback((id: string) => {
    setGoals((prev) => prev.map((g) => (g.customIconId === id ? { ...g, customIconId: undefined } : g)));
  }, []);

  return {
    goals,
    applyCustomIconDeleteToGoals,
    goalsLoading: loading,
    addGoalOpen: addOpen,
    viewingGoalId,
    openAddGoal,
    closeGoalForm,
    openGoalDetail,
    closeGoalDetail,
    createGoal,
    updateGoal,
    deleteGoal,
    contributeGoal,
    adjustGoalProgress,
    setGoalSchedule,
    pauseGoalSchedule,
    completeGoal,
    reopenGoal,
  };
}
