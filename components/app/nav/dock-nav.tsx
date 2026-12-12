"use client";

import { useRef } from "react";
import Link from "next/link";
import { Command, Plus } from "lucide-react";
import {
  motion,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
  type MotionValue,
} from "motion/react";
import { cn } from "@/lib/utils";
import { IconTooltip } from "@/components/ui/tooltip";
import { ItemIcon } from "@/components/app/item-icon";
import { DESTINATIONS } from "@/lib/nav-items";
import { ACCENT_BUTTON } from "./nav-parts";
import { useAppNav } from "./use-app-nav";

const BASE = 44;
const PEAK = 64;
// How far from a tile's centre the pointer still swells it.
const REACH = 140;

export function DockNav() {
  const nav = useAppNav();
  const reduceMotion = useReducedMotion();
  const pointerX = useMotionValue(Infinity);
  const pinned = nav.tracked.pinned;

  return (
    <div
      className="pointer-events-none fixed inset-x-0 bottom-3 z-(--z-nav) flex justify-center"
      style={{ marginBottom: "var(--safe-area-bottom)" }}
    >
      <nav
        aria-label="Primary"
        onPointerMove={reduceMotion ? undefined : (e) => pointerX.set(e.clientX)}
        onPointerLeave={() => pointerX.set(Infinity)}
        className="pointer-events-auto flex h-16 items-end gap-2 rounded-2xl border border-border bg-surface/70 px-2.5 pb-2.5 shadow-xl shadow-black/10 backdrop-blur-2xl"
      >
        {DESTINATIONS.map(({ key, label, icon: Icon, href }) => (
          <DockTile key={key} pointerX={pointerX} label={label} href={href} active={nav.currentPage === key && !nav.activeItem}>
            <Icon className="size-5" />
          </DockTile>
        ))}
        {pinned.length > 0 && <DockDivider />}
        {pinned.map((item) => (
          <DockTile
            key={item.id}
            pointerX={pointerX}
            label={item.name}
            href={`/tracked/${item.id}`}
            active={nav.activeItem?.id === item.id}
            bare
          >
            <ItemIcon item={item} size="md" />
          </DockTile>
        ))}
        <DockDivider />
        <DockTile pointerX={pointerX} label="Search  ⌘K" onClick={nav.openPalette}>
          <Command className="size-5" />
        </DockTile>
        <DockTile pointerX={pointerX} label="Add item" onClick={nav.openAdd} className={ACCENT_BUTTON}>
          <Plus className="size-5" />
        </DockTile>
      </nav>
    </div>
  );
}

function DockTile({
  pointerX,
  label,
  href,
  onClick,
  active = false,
  bare = false,
  className,
  children,
}: {
  pointerX: MotionValue<number>;
  label: string;
  href?: string;
  onClick?: () => void;
  active?: boolean;
  // The child is already a tile (an item icon), so no backing of its own.
  bare?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const distance = useTransform(pointerX, (x) => {
    const box = ref.current?.getBoundingClientRect();
    return box ? x - (box.left + box.width / 2) : Infinity;
  });
  const size = useSpring(useTransform(distance, [-REACH, 0, REACH], [BASE, PEAK, BASE]), {
    mass: 0.1,
    stiffness: 170,
    damping: 14,
  });
  const scale = useTransform(size, (s) => s / BASE);

  const tile = (
    <motion.span
      ref={ref}
      style={{ width: size, height: size }}
      className={cn(
        "flex items-center justify-center rounded-xl",
        !bare && "bg-muted/70 text-foreground",
        className,
      )}
    >
      <motion.span style={{ scale }} className="flex items-center justify-center">
        {children}
      </motion.span>
    </motion.span>
  );

  const trigger = href ? (
    <Link href={href} aria-label={label} aria-current={active ? "page" : undefined} className="relative flex flex-col items-center outline-none focus-visible:[&>span]:ring-2 focus-visible:[&>span]:ring-ring" />
  ) : (
    <button type="button" aria-label={label} onClick={onClick} className="relative flex flex-col items-center outline-none focus-visible:[&>span]:ring-2 focus-visible:[&>span]:ring-ring" />
  );

  return (
    <IconTooltip label={label} side="top" render={trigger}>
      {tile}
      {active && <span aria-hidden className="absolute -bottom-2 size-1 rounded-full bg-foreground" />}
    </IconTooltip>
  );
}

function DockDivider() {
  return <span aria-hidden className="mx-0.5 h-10 w-px self-center bg-border" />;
}
