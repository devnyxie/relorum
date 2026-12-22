"use client";

import Link from "next/link";
import { ChevronRight, Link2, Maximize2, Pin, Trash2 } from "lucide-react";
import { EndIcon } from "@/components/app/item-action-icons";
import { toast } from "sonner";
import type { Item } from "@/lib/domain";
import { END_WORDS } from "@/lib/endings";
import { Button } from "@/components/ui/button";
import { DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { MoreActionsMenu, SheetToolbar } from "./sheet-toolbar";
import { PageBar } from "./page-header";
import { IconTooltip } from "@/components/ui/tooltip";
import { useDeleteItem } from "./item-delete";

// The item's toolbar in the drawer and on its full page. Delete lives in the
// menu, away from Close, so a mis-tap can't remove the item.
export function ItemDetailHeader({
  item,
  variant,
  scrolled,
  onClose,
  onOpenFull,
  onDelete,
  onSetPinned,
  onEnd,
}: {
  item: Item;
  variant: "sheet" | "page";
  scrolled: boolean;
  onClose?: () => void;
  onOpenFull?: () => void;
  onDelete: () => void;
  onSetPinned: (pinned: boolean) => void;
  // Opens the end dialog; absent once the item has an end.
  onEnd?: () => void;
}) {
  const pinned = item.pinnedAt !== null;
  const { requestDelete, dialog: confirmDialog } = useDeleteItem(item, onDelete);

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/tracked/${item.id}`);
      toast.success("Link copied");
    } catch {
      toast.error("Couldn't copy the link");
    }
  }

  const quickActions = (
    <IconTooltip
      label={pinned ? "Unpin from sidebar" : "Pin to sidebar"}
      side="bottom"
      render={
        <Button
          variant="ghost"
          size="icon-lg"
          aria-label={pinned ? "Unpin from sidebar" : "Pin to sidebar"}
          aria-pressed={pinned}
          onClick={() => onSetPinned(!pinned)}
          className={pinned ? "text-foreground" : "text-muted-foreground"}
        />
      }
    >
      <Pin className={pinned ? "fill-current" : undefined} />
    </IconTooltip>
  );

  const menu = (
    <>
      <DropdownMenuItem onClick={copyLink}>
        <Link2 />
        Copy link
      </DropdownMenuItem>
      {onEnd && (
        <DropdownMenuItem onClick={onEnd}>
          <EndIcon type={item.type} />
          {END_WORDS[item.type].action}…
        </DropdownMenuItem>
      )}
      <DropdownMenuSeparator />
      <DropdownMenuItem variant="destructive" onClick={requestDelete}>
        <Trash2 />
        Delete item
      </DropdownMenuItem>
    </>
  );

  // The full page wears the same bar as every other page, so "Tracked" stays
  // where the list's title was and the item reads as one step deeper.
  if (variant === "page") {
    return (
      <>
        {confirmDialog}
        <PageBar className="sticky top-0 z-10 bg-surface/80 backdrop-blur-xl">
          <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1.5 text-headline font-medium tracking-tight">
            <Link href="/tracked" className="shrink-0 text-muted-foreground transition-colors hover:text-foreground">
              Tracked
            </Link>
            <ChevronRight className="size-4 shrink-0 text-faint" aria-hidden />
            <span aria-current="page" className="truncate text-foreground">
              {item.name}
            </span>
          </nav>
          <div className="-mr-2 flex shrink-0 items-center gap-1">
            {quickActions}
            <MoreActionsMenu>{menu}</MoreActionsMenu>
          </div>
        </PageBar>
      </>
    );
  }

  return (
    <>
      {confirmDialog}
      <SheetToolbar
        scrolled={scrolled}
        overCover={!item.photo}
        onClose={onClose}
        leading={
          onOpenFull && (
            <IconTooltip
              label="Open in full"
              side="bottom"
              render={<Button variant="ghost" size="icon-lg" aria-label="Open in full" onClick={onOpenFull} className="group/open" />}
            >
              <Maximize2 className="transition-transform duration-200 ease-out group-hover/open:scale-125 group-active/open:scale-95 motion-reduce:transition-none" />
            </IconTooltip>
          )
        }
        actions={quickActions}
        menu={menu}
      />
    </>
  );
}
