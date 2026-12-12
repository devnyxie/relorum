"use client";

import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { Command, PinOff, Plus, Sparkles, type LucideIcon } from "lucide-react";
import { NAV, SETTINGS_LINK, type Page } from "@/lib/nav-items";
import { cn } from "@/lib/utils";
import { IconTooltip } from "@/components/ui/tooltip";
import { ItemIcon } from "@/components/app/item-icon";
import { ACCENT_BUTTON, BrandMark, NavRow, NavSectionLabel } from "./nav-parts";
import { useReleaseNotes } from "./release-notes";
import { useAppNav, type AppNav } from "./use-app-nav";

// Sections deep enough to deserve the second column.
const PANELS: Partial<Record<Page, React.ComponentType<{ nav: AppNav }>>> = {
  tracked: TrackedPanel,
  settings: SettingsPanel,
};

export function RailNav() {
  const nav = useAppNav();
  const notes = useReleaseNotes();
  const Panel = PANELS[nav.currentPage];

  return (
    <div className="flex shrink-0">
      {notes.dialog}
      <nav aria-label="Primary" className="flex w-18 shrink-0 flex-col items-center border-r border-border bg-sidebar py-3">
        <BrandMark className="mb-3" />
        <RailButton label="Add" icon={Plus} onClick={nav.openAdd} accent />
        <ul className="mt-3 flex flex-col gap-1">
          {NAV.map(({ key, label, icon, href }) => (
            <RailLink key={key} label={label} icon={icon} href={href} active={nav.currentPage === key} />
          ))}
        </ul>
        <ul className="mt-auto flex flex-col gap-1">
          <RailButton label="Search" icon={Command} onClick={nav.openPalette} />
          <RailLink label={SETTINGS_LINK.label} icon={SETTINGS_LINK.icon} href={SETTINGS_LINK.href} active={nav.currentPage === "settings"} />
          <RailButton label="New" icon={Sparkles} onClick={notes.show} dot={notes.unseen} />
        </ul>
      </nav>
      <AnimatePresence initial={false}>
        {Panel && (
          <motion.aside
            key="panel"
            initial={{ width: 0, opacity: 0 }}
            animate={{ width: 240, opacity: 1 }}
            exit={{ width: 0, opacity: 0 }}
            transition={{ type: "spring", bounce: 0, duration: 0.3 }}
            className="overflow-hidden border-r border-border bg-sidebar"
          >
            <div className="flex h-full w-60 flex-col overflow-y-auto px-2 py-3">
              <Panel nav={nav} />
            </div>
          </motion.aside>
        )}
      </AnimatePresence>
    </div>
  );
}

const RAIL_ITEM = "flex w-14 flex-col items-center gap-1 py-1 text-caption2 transition-colors";

// Material's navigation rail: a pill behind the icon marks the current page.
function Pill({ active, accent, children }: { active?: boolean; accent?: boolean; children: React.ReactNode }) {
  return (
    <span
      className={cn(
        "relative flex h-8 w-12 items-center justify-center rounded-full transition-colors",
        accent ? ACCENT_BUTTON : active ? "bg-sidebar-accent text-foreground" : "group-hover/rail:bg-sidebar-accent/60",
      )}
    >
      {children}
    </span>
  );
}

function RailLink({ label, icon: Icon, href, active }: { label: string; icon: LucideIcon; href: string; active: boolean }) {
  return (
    <li>
      <Link
        href={href}
        aria-current={active ? "page" : undefined}
        className={cn("group/rail", RAIL_ITEM, active ? "font-medium text-foreground" : "text-muted-foreground hover:text-foreground")}
      >
        <Pill active={active}>
          <Icon className="size-4.5" />
        </Pill>
        {label}
      </Link>
    </li>
  );
}

function RailButton({
  label,
  icon: Icon,
  onClick,
  accent,
  dot,
}: {
  label: string;
  icon: LucideIcon;
  onClick: () => void;
  accent?: boolean;
  dot?: boolean;
}) {
  return (
    <li className="list-none">
      <button type="button" onClick={onClick} className={cn("group/rail", RAIL_ITEM, "text-muted-foreground hover:text-foreground")}>
        <Pill accent={accent}>
          <Icon className="size-4.5" />
          {dot && <span aria-hidden className="absolute top-1 right-2.5 size-1.5 rounded-full bg-accent" />}
        </Pill>
        {label}
      </button>
    </li>
  );
}

function PanelHeader({ title, href, linkLabel }: { title: string; href?: string; linkLabel?: string }) {
  return (
    <div className="flex h-8 items-center justify-between px-2">
      <h2 className="text-subhead font-medium text-foreground">{title}</h2>
      {href && (
        <Link href={href} className="text-caption text-muted-foreground transition-colors hover:text-foreground">
          {linkLabel}
        </Link>
      )}
    </div>
  );
}

function TrackedPanel({ nav }: { nav: AppNav }) {
  const { pinned, recent } = nav.tracked;
  const row = (item: (typeof pinned)[number], action?: React.ReactNode) => (
    <NavRow
      key={item.id}
      href={`/tracked/${item.id}`}
      label={item.name}
      icon={<ItemIcon item={item} size="sm" />}
      active={nav.activeItem?.id === item.id}
      action={action}
    />
  );
  return (
    <>
      <PanelHeader title="Tracked" href="/tracked" linkLabel="Show all" />
      {pinned.length > 0 && (
        <>
          <NavSectionLabel>Pinned</NavSectionLabel>
          <ul className="flex flex-col gap-0.5">
            {pinned.map((item) =>
              row(
                item,
                <IconTooltip
                  label="Unpin"
                  onClick={() => nav.unpin(item.id)}
                  className="flex size-6 items-center justify-center rounded text-faint transition-colors hover:bg-muted hover:text-foreground"
                >
                  <PinOff className="size-3.5" />
                </IconTooltip>,
              ),
            )}
          </ul>
        </>
      )}
      {recent.length > 0 && (
        <>
          <NavSectionLabel>Recent</NavSectionLabel>
          <ul className="flex flex-col gap-0.5">{recent.map((item) => row(item))}</ul>
        </>
      )}
    </>
  );
}

function SettingsPanel({ nav }: { nav: AppNav }) {
  return (
    <>
      <PanelHeader title="Settings" />
      <ul className="mt-2 flex flex-col gap-0.5">
        {nav.settings.map(({ slug, label, icon: Icon, href, active }) => (
          <NavRow key={slug} href={href} label={label} icon={<Icon className="size-4 shrink-0" />} active={active} />
        ))}
      </ul>
    </>
  );
}
