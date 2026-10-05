"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAppState } from "@/lib/app-state";
import { useItemDetail } from "@/lib/use-item-detail";
import { useRetained } from "@/lib/use-retained";
import { DotMatrixLoader } from "@/components/ui/dot-matrix-loader";
import { ItemDetailBody } from "./item-detail-body";
import { ItemDetailSheet } from "./item-detail-sheet";

// The one item drawer, always mounted and driven by app state (openItemId) so
// opening it never changes the URL. The full page at /tracked/[id] is the deep
// link, reached through "Open in full".
export function ItemDetailDrawer() {
  const { openItemId, closeItem } = useAppState();
  const router = useRouter();
  const pathname = usePathname();
  const result = useItemDetail(openItemId ?? "");
  const lastReady = useRetained(result.status === "ready" ? result : null);
  const open = openItemId !== null;
  const view = open ? result : (lastReady ?? result);

  useEffect(closeItem, [pathname, closeItem]);

  if (view.status === "loading") {
    return (
      <ItemDetailSheet open={open} onOpenChange={(o) => !o && closeItem()} title="Loading item">
        <div className="flex flex-1 items-center justify-center py-16 text-muted-foreground">
          <DotMatrixLoader size={28} />
        </div>
      </ItemDetailSheet>
    );
  }

  if (view.status === "not-found") {
    return (
      <ItemDetailSheet open={open} onOpenChange={(o) => !o && closeItem()} title="Item not found">
        <div className="flex flex-1 flex-col items-center justify-center gap-1 py-16 text-center">
          <p className="text-callout text-foreground">Item not found</p>
          <p className="text-caption text-muted-foreground">It may have been deleted.</p>
        </div>
      </ItemDetailSheet>
    );
  }

  const { status: _status, onDelete: deleteItem, ...bodyProps } = view;

  return (
    <ItemDetailSheet open={open} onOpenChange={(o) => !o && closeItem()} title={bodyProps.item.name}>
      <ItemDetailBody
        {...bodyProps}
        variant="sheet"
        onClose={closeItem}
        onOpenFull={() => {
          closeItem();
          router.push(`/tracked/${bodyProps.item.id}`);
        }}
        onDelete={() => {
          closeItem();
          deleteItem();
        }}
      />
    </ItemDetailSheet>
  );
}
