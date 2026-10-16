"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowLeft, Flag, Landmark, Mail, SquarePlus, Tags, Terminal } from "lucide-react";
import { SidebarBrand } from "./sidebar-brand";
import { SidebarNavLink } from "./sidebar-nav-link";

const NAV = [
  { key: "waitlist", label: "Waitlist", icon: Mail, href: "/admin/waitlist" },
  {
    key: "merchant-categories",
    label: "Merchant categories",
    icon: Tags,
    href: "/admin/merchant-categories",
  },
  {
    key: "reported-transactions",
    label: "Reported transactions",
    icon: Flag,
    href: "/admin/reported-transactions",
  },
  { key: "development", label: "Development", icon: Terminal, href: "/admin/development" },
  { key: "add-item", label: "Add item sketches", icon: SquarePlus, href: "/admin/add-item" },
  { key: "bank-picker", label: "Bank picker preview", icon: Landmark, href: "/admin/bank-picker" },
] as const;

// Visually mirrors components/app/sidebar.tsx (same width/border/brand
// treatment, same nav-link styling) but with its own nav list - admin
// screens have no use for the consumer sidebar's mini-calendar/category
// filter/add-item machinery.
export function AdminSidebar() {
  const pathname = usePathname();

  return (
    <aside className="flex h-full w-56 shrink-0 flex-col border-r border-border bg-surface">
      <SidebarBrand label="Admin" />

      <nav className="flex flex-1 flex-col gap-0.5 px-3">
        {NAV.map(({ key, label, icon, href }) => (
          <SidebarNavLink key={key} href={href} label={label} icon={icon} active={pathname.startsWith(href)} />
        ))}
      </nav>

      <div className="p-4">
        <Link
          href="/tracked"
          className="flex items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-card hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to app
        </Link>
      </div>
    </aside>
  );
}
