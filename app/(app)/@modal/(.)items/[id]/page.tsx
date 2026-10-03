"use client";

import { useParams, useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { useItemDetail } from "@/lib/use-item-detail";
import { useRetained } from "@/lib/use-retained";
import { ItemDetailBody } from "@/components/app/item-detail-body";
import { ItemDetailSheet as Sheet } from "@/components/app/item-detail-sheet";
import { DotMatrixLoader } from "@/components/ui/dot-matrix-loader";

// Intercepts client-side navigation to /items/[id] (from anywhere under
// app/(app), not just the Items page) and shows it as a dismissible sheet
// over whatever the user was already looking at, instead of the standalone
// page at app/(app)/items/[id]/page.tsx - that page still renders normally
// for a direct link, refresh, or share of the same URL, since interception
// only applies to in-app client-side transitions.
//
// The sheet itself (item-detail-sheet.tsx) picks floating right-side panel
// vs. bottom sheet internally based on width - nothing to branch on here.
export default function ItemDetailModal() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const result = useItemDetail(id);
  // Closing animates out first; navigating back is what unmounts this route,
  // so it waits for the sheet's exit transition (onExited).
  const [open, setOpen] = useState(true);
  const close = () => setOpen(false);
  const exited = () => router.back();
  // Once an item is deleted, app state drops it while the sheet is still
  // animating out. Keep showing the last loaded item for that exit instead of
  // flashing "not found" (or unmounting, which would skip onExited).
  const deletingRef = useRef(false);
  const lastReady = useRetained(result.status === "ready" ? result : null);
  const view = result.status === "not-found" && deletingRef.current && lastReady ? lastReady : result;

  if (view.status === "loading") {
    return (
      <Sheet open={open} onOpenChange={(o) => !o && close()} onExited={exited} title="Loading item">
        <div className="flex flex-1 items-center justify-center py-16 text-muted-foreground">
          <DotMatrixLoader size={28} />
        </div>
      </Sheet>
    );
  }

  if (view.status === "not-found") {
    return (
      <Sheet open={open} onOpenChange={(o) => !o && close()} onExited={exited} title="Item not found">
        <div className="flex flex-1 flex-col items-center justify-center gap-1 py-16 text-center">
          <p className="text-subhead text-foreground">Item not found</p>
          <p className="text-caption text-muted-foreground">It may have been deleted.</p>
        </div>
      </Sheet>
    );
  }

  const { status: _status, onDelete: deleteItem, ...bodyProps } = view;

  return (
    <Sheet open={open} onOpenChange={(o) => !o && close()} onExited={exited} title={bodyProps.item.name}>
      <ItemDetailBody
        {...bodyProps}
        onClose={close}
        onDelete={() => {
          deletingRef.current = true;
          close();
          deleteItem();
        }}
        compact
      />
    </Sheet>
  );
}
