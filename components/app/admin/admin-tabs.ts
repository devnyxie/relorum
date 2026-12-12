import type { ComponentType } from "react";
import { AdminWaitlist } from "./waitlist";
import { AdminMerchantCategories } from "./merchant-categories";
import { AdminReportedTransactions } from "./reported-transactions";
import { AdminExchangeRates } from "./exchange-rates";
import { AdminDataExport } from "./data-export";
import { AdminItemPageMockups } from "./item-page-mockups";
import { AdminCategoryWidgetPreview } from "./category-widget-preview";
import { AdminMarketingPageMockups } from "./marketing-page-mockups";
import { AdminNavigationLayouts } from "./navigation-layouts";

// Settings > Admin's tabs, each its own route under /settings/admin. Admin
// runs the live product; Development holds design previews that never save.
export const ADMIN_GROUPS = [
  {
    label: "Admin",
    tabs: [
      { slug: "waitlist", label: "Waitlist", Content: AdminWaitlist },
      { slug: "merchant-categories", label: "Merchant categories", Content: AdminMerchantCategories },
      { slug: "reported-transactions", label: "Reported transactions", Content: AdminReportedTransactions },
      { slug: "exchange-rates", label: "Exchange rates", Content: AdminExchangeRates },
      { slug: "data-export", label: "Data export", Content: AdminDataExport },
    ],
  },
  {
    label: "Development",
    tabs: [
      { slug: "navigation", label: "Navigation", Content: AdminNavigationLayouts },
      { slug: "item-page", label: "Item page", Content: AdminItemPageMockups },
      { slug: "category-widget", label: "Category widget", Content: AdminCategoryWidgetPreview },
      { slug: "marketing-page", label: "Marketing page", Content: AdminMarketingPageMockups },
    ],
  },
] as const satisfies readonly {
  label: string;
  tabs: readonly { slug: string; label: string; Content: ComponentType }[];
}[];

export type AdminTabSlug = (typeof ADMIN_GROUPS)[number]["tabs"][number]["slug"];

type AdminTab = { slug: AdminTabSlug; label: string; Content: ComponentType };

export const ADMIN_TABS: readonly AdminTab[] = ADMIN_GROUPS.flatMap((g): readonly AdminTab[] => g.tabs);

export const ADMIN_HREF = "/settings/admin";

export function adminTabHref(slug: AdminTabSlug): string {
  return `${ADMIN_HREF}/${slug}`;
}
