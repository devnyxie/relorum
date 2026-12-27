"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { NAV, SETTINGS_LINK } from "@/lib/nav-items";
import { AccountAvatar } from "./account-menu";
import { PUSH } from "./page-motion";

// Ends the header of every tab's own page. Pages deeper in have a way back
// and their own actions there instead.
export function SettingsAvatarLink() {
  const pathname = usePathname();
  if (!NAV.some((item) => item.href === pathname)) return null;
  return (
    <Link
      href={SETTINGS_LINK.href}
      transitionTypes={PUSH}
      aria-label={SETTINGS_LINK.label}
      className="-my-1 -mr-1.5 flex size-11 shrink-0 items-center justify-center rounded-full outline-none transition-opacity active:opacity-70 focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <AccountAvatar />
    </Link>
  );
}
