"use client";

import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { useParams, useRouter } from "next/navigation";
import { useRef } from "react";
import { useItemDetail } from "@/lib/use-item-detail";
import { ItemDetailBody } from "@/components/app/item-detail-body";
import { DotMatrixLoader } from "@/components/ui/dot-matrix-loader";

// A client component, not an RSC: items are fetched once into client state
// by lib/use-items.ts (there's no single-item server endpoint). This is the
// standalone fallback for a direct link/refresh/share of an item's URL -
// the same content normally shows as a dismissible sheet via
// app/(app)/@modal/(.)items/[id]/page.tsx, which intercepts client-side
// navigation to this same route.
export default function ItemDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const result = useItemDetail(id);
  // See app/(app)/@modal/(.)items/[id]/page.tsx for why this guard exists.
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
        <Link href="/items" className="mt-2 text-caption text-accent hover:underline">
          Back to items
        </Link>
      </div>
    );
  }

  const { status: _status, onDelete: deleteItem, ...bodyProps } = result;

  return (
    <ItemDetailBody
      {...bodyProps}
      onDelete={() => {
        deletingRef.current = true;
        router.push("/items");
        deleteItem();
      }}
      header={
        <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Link href="/items" className="transition-colors hover:text-foreground">
            Items
          </Link>
          <ChevronRight className="h-3 w-3 shrink-0 text-faint" />
          <span className="truncate text-foreground">{bodyProps.item.name}</span>
        </nav>
      }
    />
  );
}
