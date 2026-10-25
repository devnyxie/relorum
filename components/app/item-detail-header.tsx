"use client";

import Link from "next/link";
import { CalendarDays, ChevronRight, Link2, Maximize2, Pin, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { type Item, type PlanningVisibility, formatPrice, shortDate, stillCharged } from "@/lib/domain";
import { useConfirm } from "@/lib/use-confirm";
import { saveWithFeedback } from "@/lib/save";
import { Button } from "@/components/ui/button";
import {
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@/components/ui/dropdown-menu";
import { SheetToolbar } from "./sheet-toolbar";
import { IconTooltip } from "@/components/ui/tooltip";
import { useHasSidebar } from "@/lib/app-sidebar";
import { SidebarToggle } from "./sidebar-toggle";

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
  onSetPlanning,
}: {
  item: Item;
  variant: "sheet" | "page";
  scrolled: boolean;
  onClose?: () => void;
  onOpenFull?: () => void;
  onDelete: () => void;
  onSetPinned: (pinned: boolean) => void;
  onSetPlanning: (visibility: PlanningVisibility) => Promise<void>;
}) {
  const pinned = item.pinnedAt !== null;
  const { confirm, dialog: confirmDialog } = useConfirm();
  const hasSidebar = useHasSidebar();

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/tracked/${item.id}`);
      toast.success("Link copied");
    } catch {
      toast.error("Couldn't copy the link");
    }
  }

  async function handleDelete() {
    // Deleting here doesn't stop a payment the bank still makes.
    const charge = stillCharged(item);
    const confirmed = await confirm({
      title: `Delete "${item.name}"?`,
      description: charge
        ? `It's still being charged - last ${formatPrice(charge.price, charge.currency)} on ${shortDate(charge.date)}. Deleting it here won't stop the payments.`
        : "This can't be undone.",
      confirmLabel: charge ? "Delete anyway" : "Delete",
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
            </>
          ) : (
            <>
              {hasSidebar && <SidebarToggle className="pl-1" />}
              <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1.5 text-footnote text-muted-foreground">
                <Link href="/tracked" className="transition-colors hover:text-foreground">
                  Tracked
                </Link>
                <ChevronRight className="size-3 shrink-0 text-faint" aria-hidden />
                <span className="truncate text-foreground">{item.name}</span>
              </nav>
            </>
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
            {/* Whether it can appear on Calendar and Due Soon. Automatically
                hides items tracked from a whole shop, which have no real due date. */}
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>
                <CalendarDays />
                Show on Calendar
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent>
                <DropdownMenuRadioGroup
                  value={item.planningVisibility}
                  onValueChange={(next) => saveWithFeedback(() => onSetPlanning(next as PlanningVisibility))}
                >
                  <DropdownMenuRadioItem value="auto">Automatically</DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="always">Always</DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="never">Never</DropdownMenuRadioItem>
                </DropdownMenuRadioGroup>
              </DropdownMenuSubContent>
            </DropdownMenuSub>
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
