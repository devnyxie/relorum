"use client";

import { useAppState } from "@/lib/app-state";
import { useRetained } from "@/lib/use-retained";
import { AddItemModal } from "@/components/app/add-item/add-item-modal";
import { ItemDetailDrawer } from "@/components/app/item-detail-drawer";
import { LogEventModal } from "@/components/app/log-event-modal";
import { NewWishSheet } from "@/components/app/wishlist/new-wish-sheet";
import { WishDetailSheet } from "@/components/app/wishlist/wish-detail-sheet";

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
    wishes,
    addWishOpen,
    wishIdea,
    closeAddWish,
    createWish,
    viewingWishId,
    closeWish,
  } = useAppState();
  const viewedWish = useRetained(wishes.find((w) => w.id === viewingWishId));
  const loggedItem = useRetained(items.find((i) => i.id === logModalItemId));

  return (
    <>
      <ItemDetailDrawer />

      <AddItemModal open={addOpen} onClose={closeAddItem} onSave={addItem} initialSeriesId={presetSeriesId} />

      <NewWishSheet open={addWishOpen} idea={wishIdea} onClose={closeAddWish} onCreate={createWish} />

      <WishDetailSheet open={viewingWishId !== null} wish={viewedWish} onClose={closeWish} />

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
