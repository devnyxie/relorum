"use client";

import Link from "next/link";
import { useAppState } from "@/lib/app-state";

// A real link to the item's full page that, on a plain click, opens the
// drawer instead. Modified clicks (new tab, new window) keep the href.
export function ItemLink({
  itemId,
  onOpen,
  ...props
}: Omit<React.ComponentProps<typeof Link>, "href"> & { itemId: string; onOpen?: () => void }) {
  const { openItem } = useAppState();

  return (
    <Link
      href={`/tracked/${itemId}`}
      onClick={(e) => {
        props.onClick?.(e);
        if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        onOpen?.();
        openItem(itemId);
      }}
      {...props}
    />
  );
}
