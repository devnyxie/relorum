"use client";

import Link from "next/link";
import { ChevronRight, Link2, Maximize2, MoreHorizontal, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { type Item, TYPE_META } from "@/lib/domain";
import { useConfirm } from "@/lib/use-confirm";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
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
}: {
  item: Item;
  variant: "sheet" | "page";
  scrolled: boolean;
  onClose?: () => void;
  onOpenFull?: () => void;
  onDelete: () => void;
}) {
  const { confirm, dialog: confirmDialog } = useConfirm();

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/items/${item.id}`);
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
    <header
      className={cn(
        "sticky top-0 z-10 flex min-h-14 shrink-0 items-center justify-between gap-2 border-b bg-surface/80 px-3 backdrop-blur-xl transition-[border-color] md:px-5",
        scrolled ? "border-border" : "border-transparent",
      )}
    >
      {confirmDialog}
      <div className="flex min-w-0 items-center gap-1">
        {variant === "sheet" ? (
          <>
            {onOpenFull && (
              <IconTooltip
                label="Open in full"
                side="bottom"
                render={<Button variant="ghost" size="icon-lg" aria-label="Open in full" onClick={onOpenFull} />}
              >
                <Maximize2 />
              </IconTooltip>
            )}
            <span className="flex min-w-0 items-center gap-1.5 truncate pl-1 text-footnote text-muted-foreground">
              {item.category}
              <ChevronRight className="size-3 shrink-0 text-faint" aria-hidden />
              {TYPE_META[item.type].label}
            </span>
          </>
        ) : (
          <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1.5 text-footnote text-muted-foreground">
            <Link href="/items" className="transition-colors hover:text-foreground">
              Items
            </Link>
            <ChevronRight className="size-3 shrink-0 text-faint" aria-hidden />
            <span className="truncate text-foreground">{item.name}</span>
          </nav>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-1">
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="ghost" size="icon-lg" aria-label="More actions" />}>
            <MoreHorizontal />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={copyLink}>
              <Link2 />
              Copy link
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onClick={handleDelete}>
              <Trash2 />
              Delete item
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        {onClose && (
          <Button variant="ghost" size="icon-lg" aria-label="Close" onClick={onClose}>
            <X />
          </Button>
        )}
      </div>
    </header>
  );
}
