"use client";

import { useParams, useRouter } from "next/navigation";
import { useRef } from "react";
import { useItemDetail } from "@/lib/use-item-detail";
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
  const close = () => router.back();
  // Guards against a "not found" flash: the delete request's app-state
  // update can land while this route is still mounted (e.g. during the
  // sheet's close animation), which would otherwise re-derive not-found
  // for the item that's being deleted right as it's closing.
  const deletingRef = useRef(false);

  if (result.status === "loading") {
    return (
      <Sheet open onOpenChange={(open) => !open && close()} title="Loading item">
        <div className="flex flex-1 items-center justify-center py-16 text-muted-foreground">
          <DotMatrixLoader size={28} />
        </div>
      </Sheet>
    );
  }

  if (result.status === "not-found") {
    if (deletingRef.current) return null;
    return (
      <Sheet open onOpenChange={(open) => !open && close()} title="Item not found">
        <div className="flex flex-1 flex-col items-center justify-center gap-1 py-16 text-center">
          <p className="text-subhead text-foreground">Item not found</p>
          <p className="text-caption text-muted-foreground">It may have been deleted.</p>
        </div>
      </Sheet>
    );
  }

  const { status: _status, onDelete: deleteItem, ...bodyProps } = result;

  return (
    <Sheet open onOpenChange={(open) => !open && close()} title={bodyProps.item.name}>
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
