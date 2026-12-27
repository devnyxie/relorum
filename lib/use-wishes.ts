"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { useAuth } from "./auth-context";
import type { WishIdea } from "./wish-ideas";
import { moveWish as reorder, type WishPlace } from "./wish-order";
import {
  contributeWish as apiContributeWish,
  createWish as apiCreateWish,
  decideWish as apiDecideWish,
  deleteWish as apiDeleteWish,
  getWishes,
  moveWish as apiMoveWish,
  pauseWishSchedule as apiPauseWishSchedule,
  reopenWish as apiReopenWish,
  setWishHoldings as apiSetWishHoldings,
  wishPhotos,
  setWishPrice as apiSetWishPrice,
  setWishPurchase as apiSetWishPurchase,
  setWishSchedule as apiSetWishSchedule,
  stopSavingWish as apiStopSavingWish,
  undoWishDecision as apiUndoWishDecision,
  updateWish as apiUpdateWish,
  type AccountAmount,
  type NeedsConfirmation,
  type NewWish,
  type ScheduleInput,
  type Wish,
  type WishFields,
} from "./wishes-api";

// Shared: the wishlist page, Home's and Expenses' saving cards, the
// calendar, balances and the command palette all read the same list. Money
// set aside changes the balance, so useMoney refetches when this list does.
export function useWishes() {
  const { user } = useAuth();
  const [wishes, setWishes] = useState<Wish[]>([]);
  const [wishesLoading, setLoading] = useState(true);
  const [wishesFailed, setFailed] = useState(false);
  const [addWishOpen, setAddWishOpen] = useState(false);
  const [wishIdea, setWishIdea] = useState<WishIdea | null>(null);
  const [viewingWishId, setViewingWishId] = useState<string | null>(null);

  const refreshWishes = useCallback(async () => {
    if (!user) {
      setWishes([]);
      return;
    }
    setLoading(true);
    try {
      setWishes(await getWishes());
      setFailed(false);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    refreshWishes();
  }, [refreshWishes]);

  // A bought wish shows its payment's amount, day and name, so it's stale
  // once transactions change.
  const hasPurchases = wishes.some((w) => w.outcome?.purchase);
  const refreshPurchases = useCallback(async () => {
    if (hasPurchases) await refreshWishes();
  }, [hasPurchases, refreshWishes]);

  const replace = useCallback((updated: Wish) => {
    setWishes((prev) => (prev.some((w) => w.id === updated.id) ? prev.map((w) => (w.id === updated.id ? updated : w)) : [...prev, updated]));
    return updated;
  }, []);

  const openAddWish = useCallback(() => {
    setWishIdea(null);
    setAddWishOpen(true);
  }, []);
  const openWishIdea = useCallback((idea: WishIdea) => {
    setWishIdea(idea);
    setAddWishOpen(true);
  }, []);
  const closeAddWish = useCallback(() => setAddWishOpen(false), []);
  const openWish = useCallback((id: string) => setViewingWishId(id), []);
  const closeWish = useCallback(() => setViewingWishId(null), []);

  const createWish = useCallback(
    async (input: NewWish, photo?: Blob) => {
      const created = replace(await apiCreateWish(input, photo));
      setAddWishOpen(false);
      toast.success("Added to your wishlist");
      return created;
    },
    [replace],
  );

  // A picture is enough for a wish; the rest can be filled in later.
  const addWishFromPhoto = useCallback(
    async (photo: Blob, currency: string) => {
      const id = toast.loading("Adding to your wishlist");
      try {
        const created = replace(await apiCreateWish({ currency }, photo));
        toast.success("Added to your wishlist", { id, action: { label: "Add details", onClick: () => openWish(created.id) } });
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Couldn't add it", { id });
      }
    },
    [replace, openWish],
  );

  // Shown right away and saved one at a time, since each move is relative to
  // the one before.
  const moves = useRef<Promise<unknown>>(Promise.resolve());
  const moveWish = useCallback(
    (id: string, place: WishPlace) => {
      setWishes((prev) => reorder(prev, id, place));
      moves.current = moves.current
        .then(() => apiMoveWish(id, place))
        .catch(() => {
          toast.error("Couldn't save the new order");
          return refreshWishes();
        });
    },
    [refreshWishes],
  );

  // Edits throw; callers report them through lib/save.ts.
  const updateWish = useCallback(async (id: string, input: WishFields) => {
    replace(await apiUpdateWish(id, input));
  }, [replace]);

  const setWishPrice = useCallback(async (id: string, amount: number) => {
    replace(await apiSetWishPrice(id, amount));
  }, [replace]);

  const setWishPhoto = useCallback(async (id: string, file: Blob) => {
    replace(await wishPhotos.set(id, file));
  }, [replace]);

  const removeWishPhoto = useCallback(async (id: string) => {
    replace(await wishPhotos.remove(id));
  }, [replace]);

  const deleteWish = useCallback(async (id: string) => {
    try {
      await apiDeleteWish(id);
      setWishes((prev) => prev.filter((w) => w.id !== id));
    } catch {
      toast.error("Couldn't delete it");
    }
  }, []);

  // Money set aside returns a confirmation rather than committing when it's
  // more than is free; the caller shows it and retries with force. Real
  // errors throw.
  const contributeWish = useCallback(
    async (id: string, input: AccountAmount, force = false): Promise<Wish | NeedsConfirmation> => {
      const result = await apiContributeWish(id, input, force);
      if ("needsConfirmation" in result) return result;
      toast.success("Set aside");
      return replace(result);
    },
    [replace],
  );

  const setWishHoldings = useCallback(
    async (id: string, holdings: AccountAmount[], force = false): Promise<Wish | NeedsConfirmation> => {
      const result = await apiSetWishHoldings(id, holdings, force);
      return "needsConfirmation" in result ? result : replace(result);
    },
    [replace],
  );

  const setWishSchedule = useCallback(
    async (id: string, input: ScheduleInput) => replace(await apiSetWishSchedule(id, input)),
    [replace],
  );

  const pauseWishSchedule = useCallback(async (id: string) => {
    replace(await apiPauseWishSchedule(id));
  }, [replace]);

  // The decisions below toast their own outcome and return the wish, or
  // null when it failed. `undo` adds an Undo button to the toast.
  const run = useCallback(
    async (
      work: () => Promise<Wish>,
      success: string,
      failure: string,
      { undo }: { undo?: () => Promise<Wish> } = {},
    ): Promise<Wish | null> => {
      try {
        const updated = replace(await work());
        toast.success(success, undo && {
          action: {
            label: "Undo",
            onClick: () =>
              undo()
                .then((restored) => {
                  replace(restored);
                  toast.success("Undone");
                })
                .catch((err) => toast.error(err instanceof Error ? err.message : "Couldn't undo it")),
          },
        });
        return updated;
      } catch (err) {
        toast.error(err instanceof Error ? err.message : failure);
        return null;
      }
    },
    [replace],
  );

  const buyWish = useCallback(
    (id: string, transactionId?: string) =>
      run(() => apiDecideWish(id, { kind: "bought", transactionId }), "Marked as bought", "Couldn't mark it bought", {
        undo: () => apiUndoWishDecision(id),
      }),
    [run],
  );

  const setWishPurchase = useCallback(
    (id: string, transactionId: string | null) =>
      run(
        () => apiSetWishPurchase(id, transactionId),
        transactionId ? "Payment linked" : "Payment unlinked",
        transactionId ? "Couldn't link it" : "Couldn't unlink it",
      ),
    [run],
  );

  const dropWish = useCallback(
    (id: string) =>
      run(() => apiDecideWish(id, { kind: "dropped" }), "Let it go", "Couldn't let it go", { undo: () => apiUndoWishDecision(id) }),
    [run],
  );

  const reopenWish = useCallback(
    (id: string) => run(() => apiReopenWish(id), "Back on your wishlist", "Couldn't reopen it"),
    [run],
  );

  const stopSaving = useCallback(
    (id: string) => run(() => apiStopSavingWish(id), "Back to wanted", "Couldn't stop saving"),
    [run],
  );

  // A deleted upload: the server already put its wishes back on the default icon.
  const applyCustomIconDeleteToWishes = useCallback((id: string) => {
    setWishes((prev) => prev.map((w) => (w.customIconId === id ? { ...w, customIconId: undefined } : w)));
  }, []);

  return {
    wishes,
    wishesLoading,
    wishesFailed,
    refreshWishes,
    refreshPurchases,
    addWishOpen,
    wishIdea,
    openAddWish,
    openWishIdea,
    closeAddWish,
    viewingWishId,
    openWish,
    closeWish,
    createWish,
    addWishFromPhoto,
    moveWish,
    updateWish,
    setWishPrice,
    setWishPhoto,
    removeWishPhoto,
    deleteWish,
    contributeWish,
    setWishHoldings,
    setWishSchedule,
    pauseWishSchedule,
    buyWish,
    setWishPurchase,
    dropWish,
    reopenWish,
    stopSaving,
    applyCustomIconDeleteToWishes,
  };
}
