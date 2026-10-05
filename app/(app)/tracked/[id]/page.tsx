"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useRef } from "react";
import { useItemDetail } from "@/lib/use-item-detail";
import { ItemDetailBody } from "@/components/app/item-detail-body";
import { DotMatrixLoader } from "@/components/ui/dot-matrix-loader";

// The standalone item page: the deep link behind "Open in full", and the
// target of a shared URL or refresh. Items are fetched once into client state
// by lib/use-items.ts (there's no single-item server endpoint), hence a
// client component.
export default function ItemDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const result = useItemDetail(id);
  // The delete drops the item from state before the push to /items lands;
  // this keeps that frame from flashing "Item not found".
  const deletingRef = useRef(false);

  if (result.status === "loading") {
    return (
      <div className="flex flex-1 items-center justify-center text-muted-foreground">
        <DotMatrixLoader size={28} />
      </div>
    );
  }

  if (result.status === "not-found") {
    if (deletingRef.current) return null;
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-2 text-center">
        <p className="text-callout text-foreground">Item not found</p>
        <p className="text-caption text-muted-foreground">It may have been deleted.</p>
        <Link href="/tracked" className="mt-2 text-caption text-accent hover:underline">
          Back to items
        </Link>
      </div>
    );
  }

  const { status: _status, onDelete: deleteItem, ...bodyProps } = result;

  return (
    <ItemDetailBody
      {...bodyProps}
      variant="page"
      onDelete={() => {
        deletingRef.current = true;
        router.push("/tracked");
        deleteItem();
      }}
    />
  );
}
