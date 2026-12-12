"use client";

import { Fragment } from "react";
import Link from "next/link";
import { ChevronsUpDown } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuLinkItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ItemIcon } from "@/components/app/item-icon";
import { DESTINATIONS } from "@/lib/nav-items";
import { AddButton, BrandMark, SearchField } from "./nav-parts";
import { useReleaseNotes } from "./release-notes";
import { useAppNav, type AppNav } from "./use-app-nav";

type Option = { key: string; href: string; label: string; icon: React.ReactNode; active: boolean };
type Crumb = {
  key: string;
  // Absent when the level is only a choice still to make.
  href?: string;
  label: string;
  icon?: React.ReactNode;
  groups: { label: string; options: Option[] }[];
};

// The path to the current page; every level switches between its siblings.
function crumbsFor(nav: AppNav): Crumb[] {
  const section = DESTINATIONS.find((d) => d.key === nav.currentPage)!;
  const crumbs: Crumb[] = [
    {
      key: "section",
      href: section.href,
      label: section.label,
      icon: <section.icon className="size-3.5" />,
      groups: [
        {
          label: "Go to",
          options: DESTINATIONS.map(({ key, href, label, icon: Icon }) => ({
            key,
            href,
            label,
            icon: <Icon />,
            active: key === nav.currentPage,
          })),
        },
      ],
    },
  ];

  if (nav.currentPage === "tracked") {
    const item = nav.activeItem;
    const toOption = (i: NonNullable<AppNav["activeItem"]>): Option => ({
      key: i.id,
      href: `/tracked/${i.id}`,
      label: i.name,
      icon: <ItemIcon item={i} size="xs" />,
      active: i.id === item?.id,
    });
    const { pinned, recent } = nav.tracked;
    crumbs.push({
      key: "item",
      href: item ? `/tracked/${item.id}` : undefined,
      label: item?.name ?? "Open an item",
      icon: item ? <ItemIcon item={item} size="xs" /> : undefined,
      groups: [
        { label: "Pinned", options: pinned.map(toOption) },
        { label: "Recent", options: recent.map(toOption) },
      ].filter((g) => g.options.length > 0),
    });
  }

  if (nav.currentPage === "settings") {
    const current = nav.settings.find((s) => s.active);
    crumbs.push({
      key: "setting",
      href: current?.href,
      label: current?.label ?? "Choose a section",
      icon: current ? <current.icon className="size-3.5" /> : undefined,
      groups: [
        {
          label: "Settings",
          options: nav.settings.map(({ slug, href, label, icon: Icon, active }) => ({ key: slug, href, label, icon: <Icon />, active })),
        },
      ],
    });
  }

  return crumbs;
}

export function BreadcrumbNav() {
  const nav = useAppNav();
  const notes = useReleaseNotes();
  const crumbs = crumbsFor(nav);

  return (
    <header className="relative z-(--z-nav) flex h-11 shrink-0 items-center gap-1 border-b border-border bg-surface px-3">
      {notes.dialog}
      <BrandMark className="mr-1" />
      <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1">
        {crumbs.map((crumb, i) => (
          <Fragment key={crumb.key}>
            <Slash />
            <CrumbSwitcher crumb={crumb} last={i === crumbs.length - 1} />
          </Fragment>
        ))}
      </nav>
      <div className="ml-auto flex items-center gap-2 pl-4">
        <button
          type="button"
          onClick={notes.show}
          className="flex items-center gap-1.5 rounded-md px-2 py-1 text-caption text-faint transition-colors hover:text-muted-foreground"
        >
          {notes.unseen && <span aria-hidden className="size-1.5 rounded-full bg-accent" />}
          {notes.label}
        </button>
        <SearchField onClick={nav.openPalette} className="w-56" />
        <AddButton onClick={nav.openAdd} />
      </div>
    </header>
  );
}

function Slash() {
  return (
    <svg aria-hidden viewBox="0 0 16 16" className="size-4 shrink-0 text-border" fill="none" stroke="currentColor" strokeWidth="1.5">
      <path d="M10.5 2.5 5.5 13.5" strokeLinecap="round" />
    </svg>
  );
}

function CrumbSwitcher({ crumb, last }: { crumb: Crumb; last: boolean }) {
  const labelClass = cn(
    "flex min-w-0 items-center gap-1.5 rounded-md py-1 pl-1.5 pr-1 text-footnote transition-colors",
    last ? "font-medium text-foreground" : "text-muted-foreground hover:text-foreground",
    !crumb.href && "text-faint",
  );
  const label = (
    <>
      {crumb.icon}
      <span className="max-w-56 truncate">{crumb.label}</span>
    </>
  );

  return (
    <div className="flex min-w-0 items-center rounded-md transition-colors hover:bg-muted/50">
      {crumb.href ? (
        <Link href={crumb.href} aria-current={last ? "page" : undefined} className={labelClass}>
          {label}
        </Link>
      ) : (
        <span className={labelClass}>{label}</span>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label={`Switch ${crumb.label}`}
          className="flex h-6 w-5 items-center justify-center rounded text-faint transition-colors hover:bg-muted hover:text-foreground data-popup-open:bg-muted data-popup-open:text-foreground"
        >
          <ChevronsUpDown className="size-3.5" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" sideOffset={8} className="max-h-96 min-w-56">
          {crumb.groups.length === 0 && <p className="px-2 py-1.5 text-footnote text-muted-foreground">Nothing here yet</p>}
          {crumb.groups.map((group, i) => (
            <Fragment key={group.label}>
              {i > 0 && <DropdownMenuSeparator />}
              <DropdownMenuGroup>
                <DropdownMenuLabel>{group.label}</DropdownMenuLabel>
                {group.options.map((option) => (
                  <DropdownMenuLinkItem
                    key={option.key}
                    render={<Link href={option.href} aria-current={option.active ? "page" : undefined} />}
                    className={cn(option.active && "font-medium text-foreground")}
                  >
                    {option.icon}
                    <span className="truncate">{option.label}</span>
                  </DropdownMenuLinkItem>
                ))}
              </DropdownMenuGroup>
            </Fragment>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
