"use client";

import { useParams, useRouter } from "next/navigation";
import { useItemDetail } from "@/lib/use-item-detail";
import { useIsDesktop } from "@/lib/use-is-desktop";
import { ItemDetailBody } from "@/components/app/item-detail-body";
import { ItemDetailSheetDesktop } from "@/components/app/item-detail-sheet-baseui";
import { ItemDetailSheetMobile } from "@/components/app/item-detail-sheet-mobile";
import { DotMatrixLoader } from "@/components/ui/dot-matrix-loader";

// Intercepts client-side navigation to /items/[id] (from anywhere under
// app/(app), not just the Items page) and shows it as a dismissible sheet
// over whatever the user was already looking at, instead of the standalone
// page at app/(app)/items/[id]/page.tsx - that page still renders normally
// for a direct link, refresh, or share of the same URL, since interception
// only applies to in-app client-side transitions.
//
// Which sheet: a floating right-side panel on desktop/laptop width, a
// bottom sheet with a drag handle on phone width (the native iOS
// convention for this interaction). isDesktop is null until the media
// query resolves on mount; rendering nothing for that one tick avoids
// flashing the wrong variant before flipping.
export default function ItemDetailModal() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const result = useItemDetail(id);
  const isDesktop = useIsDesktop();
  const close = () => router.back();

  if (isDesktop === null) return null;

  const Sheet = isDesktop ? ItemDetailSheetDesktop : ItemDetailSheetMobile;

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
    return (
      <Sheet open onOpenChange={(open) => !open && close()} title="Item not found">
        <div className="flex flex-1 flex-col items-center justify-center gap-1 py-16 text-center">
          <p className="text-[14px] text-foreground">Item not found</p>
          <p className="text-[12px] text-muted-foreground">It may have been deleted.</p>
        </div>
      </Sheet>
    );
  }

  const { status: _status, ...bodyProps } = result;

  return (
    <Sheet open onOpenChange={(open) => !open && close()} title={bodyProps.item.name}>
      <ItemDetailBody {...bodyProps} onClose={close} />
    </Sheet>
  );
}
