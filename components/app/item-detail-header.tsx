"use client";

import Link from "next/link";
import { ChevronRight, Link2, Maximize2, Pin, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { type Item, TYPE_META } from "@/lib/domain";
import { useConfirm } from "@/lib/use-confirm";
import { Button } from "@/components/ui/button";
import { DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { SheetToolbar } from "./sheet-toolbar";
import { IconTooltip } from "@/components/ui/tooltip";

// Sticky toolbar shared by the drawer and the full page. Delete lives in the
// menu, away from Close, so a mis-tap can't remove the item.
export function ItemDetailHeader({
  item,
  variant,
  scrolled,
  onClose,
  onOpenFull,
  onDelete,
  onSetPinned,
}: {
  item: Item;
  variant: "sheet" | "page";
  scrolled: boolean;
  onClose?: () => void;
  onOpenFull?: () => void;
  onDelete: () => void;
  onSetPinned: (pinned: boolean) => void;
}) {
  const pinned = item.pinnedAt !== null;
  const { confirm, dialog: confirmDialog } = useConfirm();

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/tracked/${item.id}`);
      toast.success("Link copied");
    } catch {
      toast.error("Couldn't copy the link");
    }
  }

  async function handleDelete() {
    const confirmed = await confirm({
      title: `Delete "${item.name}"?`,
      description: "This can't be undone.",
      confirmLabel: "Delete",
      destructive: true,
    });
    if (confirmed) onDelete();
  }

  return (
    <>
      {confirmDialog}
      <SheetToolbar
        scrolled={scrolled}
        onClose={onClose}
        leading={
          variant === "sheet" ? (
            <>
              {onOpenFull && (
                <IconTooltip
                  label="Open in full"
                  side="bottom"
                  render={<Button variant="ghost" size="icon-lg" aria-label="Open in full" onClick={onOpenFull} className="group/open" />}
                >
                  <Maximize2 className="transition-transform duration-200 ease-out group-hover/open:scale-125 group-active/open:scale-95 motion-reduce:transition-none" />
                </IconTooltip>
              )}
              <span className="flex min-w-0 items-center gap-1.5 truncate pl-1 text-footnote text-muted-foreground">
                {TYPE_META[item.type].label}
              </span>
            </>
          ) : (
            <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1.5 text-footnote text-muted-foreground">
              <Link href="/tracked" className="transition-colors hover:text-foreground">
                Tracked
              </Link>
              <ChevronRight className="size-3 shrink-0 text-faint" aria-hidden />
              <span className="truncate text-foreground">{item.name}</span>
            </nav>
          )
        }
        actions={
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
        }
        menu={
          <>
            <DropdownMenuItem onClick={copyLink}>
              <Link2 />
              Copy link
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onClick={handleDelete}>
              <Trash2 />
              Delete item
            </DropdownMenuItem>
          </>
        }
      />
    </>
  );
}
