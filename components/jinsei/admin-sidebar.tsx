"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowLeft, Flag, Mail, Tags, Terminal } from "lucide-react";
import { cn } from "@/lib/utils";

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
] as const;

// Visually mirrors components/jinsei/sidebar.tsx (same width/border/brand
// treatment, same nav-link styling) but with its own nav list - admin
// screens have no use for the consumer sidebar's mini-calendar/category
// filter/add-item machinery.
export function AdminSidebar() {
  const pathname = usePathname();

  return (
    <aside className="flex h-full w-56 shrink-0 flex-col border-r border-border bg-surface">
      <div className="flex items-center gap-2 px-5 pb-4 pt-5">
        <img src="/icon-light.svg" alt="" className="size-6" />
        <span className="text-[15px] font-medium tracking-tight text-muted-foreground">
          Admin
        </span>
      </div>

      <nav className="flex flex-1 flex-col gap-0.5 px-3">
        {NAV.map(({ key, label, icon: Icon, href }) => {
          const active = pathname.startsWith(href);
          return (
            <Link
              key={key}
              href={href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-[13px] transition-colors",
                active
                  ? "bg-card text-foreground"
                  : "text-muted-foreground hover:bg-card/60 hover:text-foreground",
              )}
            >
              <Icon className="h-4 w-4" />
              {label}
            </Link>
          );
        })}
      </nav>

      <div className="p-4">
        <Link
          href="/"
          className="flex items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-[12px] text-muted-foreground transition-colors hover:bg-card hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to app
        </Link>
      </div>
    </aside>
  );
}
