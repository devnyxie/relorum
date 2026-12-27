"use client";

import { GripVertical } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { WishlistLayout } from "@/lib/view-settings";
import { placeIn, type WishPlace } from "@/lib/wish-order";
import { wishName, type Wish } from "@/lib/wishes-api";
import { ArrangeBoard, DRAG_HANDLE } from "../arrange-board";
import { GLASS } from "../glass";
import { WishCard, WishRowButton } from "./wish-parts";

const DIMMED = "opacity-50 grayscale";

const galleryColumns = (width: number) => (width < 520 ? 2 : 3);

// Wishes as pictures or rows, open ones first and in the user's order, which
// dragging changes. Decided ones stay at the end.
export function WishBoard({
  wishes,
  layout,
  dimDecided,
  onOpen,
  onMove,
}: {
  wishes: Wish[];
  layout: WishlistLayout;
  dimDecided: boolean;
  onOpen: (id: string) => void;
  onMove: (id: string, place: WishPlace) => void;
}) {
  const ids = wishes.map((w) => w.id);
  const byId = new Map(wishes.map((w) => [w.id, w]));
  const dim = (wish: Wish) => cn(dimDecided && wish.outcome && DIMMED);
  const shared = {
    ids,
    pinned: wishes.filter((w) => w.outcome).length,
    nameOf: (id: string) => wishName(byId.get(id)!),
    onMove: (id: string, order: string[]) => {
      const place = placeIn(ids, order, id);
      if (place) onMove(id, place);
    },
  };

  if (layout === "gallery") {
    return (
      <ArrangeBoard
        {...shared}
        columnsFor={galleryColumns}
        gapX={14}
        gapY={20}
        tiles
        className="animate-fade-in"
        renderItem={(id) => {
          const wish = byId.get(id)!;
          return <WishCard wish={wish} onOpen={onOpen} className={dim(wish)} />;
        }}
      />
    );
  }
  return (
    <Card className={cn("py-1", GLASS)}>
      <CardContent className="px-2">
        <ArrangeBoard
          {...shared}
          renderItem={(id, first) => {
            const wish = byId.get(id)!;
            return (
              <div
                className={cn(
                  "flex items-center border-t border-border group-data-lifted/arrange:rounded-xl group-data-lifted/arrange:border-transparent group-data-lifted/arrange:bg-raised group-data-lifted/arrange:shadow-xl",
                  first && "border-transparent",
                  dim(wish),
                )}
              >
                <WishRowButton wish={wish} onOpen={onOpen} detailed />
                {!wish.outcome && <MoveHandle name={wishName(wish)} />}
              </div>
            );
          }}
        />
      </CardContent>
    </Card>
  );
}

function MoveHandle({ name }: { name: string }) {
  return (
    <button
      type="button"
      {...DRAG_HANDLE}
      aria-label={`Move ${name}`}
      title="Drag, or use the arrow keys"
      className="flex h-11 w-9 shrink-0 cursor-grab touch-none items-center justify-center rounded-lg text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50"
    >
      <GripVertical className="size-4" />
    </button>
  );
}
