"use client";

import { createContext, useContext, type ComponentType } from "react";
import { useNavLayout, type NavLayoutId } from "@/lib/nav-layout";
import { useIsDesktop } from "@/lib/use-is-desktop";
import { AppSidebar } from "./sidebar-nav";
import { SidebarToggle } from "./sidebar-toggle";
import { TopBarNav } from "./top-bar-nav";
import { BottomTabBar } from "./bottom-tab-bar";
import { SettingsAvatarLink } from "./settings-avatar-link";

type Leading = ComponentType<{ className?: string }>;

// Where a navigation layout puts itself around the page: beside or above it
// (`before`), below or over it (`after`), and/or leading each page's header.
// A layout that already draws a bar across the top sets `topBar`, so page
// headers render without bar chrome instead of stacking a second bar. A
// layout whose chrome doesn't list the settings sections sets
// `settingsSidebar`, so settings list them in-page, GitHub-style. A layout
// with no way into settings of its own ends page headers with one (`Trailing`).
export type NavFrame = {
  direction: "row" | "col";
  Before?: ComponentType;
  After?: ComponentType;
  Leading?: Leading;
  topBar?: boolean;
  settingsSidebar?: boolean;
  Trailing?: ComponentType;
};

const DESKTOP_FRAMES: Record<NavLayoutId, NavFrame> = {
  sidebar: { direction: "row", Before: AppSidebar, Leading: SidebarToggle },
  "top-bar": { direction: "col", Before: TopBarNav, topBar: true, settingsSidebar: true },
};

const PHONE_FRAME: NavFrame = { direction: "col", After: BottomTabBar, Trailing: SettingsAvatarLink };

// Unknown width (first tick) counts as desktop, since most sessions load there.
export function useNavFrame(): NavFrame {
  const layout = useNavLayout();
  return useIsDesktop() === false ? PHONE_FRAME : DESKTOP_FRAMES[layout];
}

const FrameContext = createContext<NavFrame | null>(null);

export const NavFrameProvider = FrameContext.Provider;

// The layout's control at the start of a page header, if it has one.
export function useNavLeading(): Leading | null {
  return useContext(FrameContext)?.Leading ?? null;
}

export function useNavHasTopBar(): boolean {
  return useContext(FrameContext)?.topBar ?? false;
}

// The layout's control at the end of a page header, if it has one.
export function useNavTrailing(): ComponentType | null {
  return useContext(FrameContext)?.Trailing ?? null;
}

export function useNavSettingsSidebar(): boolean {
  return useContext(FrameContext)?.settingsSidebar ?? false;
}
