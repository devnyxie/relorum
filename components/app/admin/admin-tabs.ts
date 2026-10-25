// Settings > Admin's top tabs, each its own route under /settings/admin.
export const ADMIN_TABS = [
  { slug: "waitlist", label: "Waitlist" },
  { slug: "merchant-categories", label: "Merchant categories" },
  { slug: "reported-transactions", label: "Reported transactions" },
  { slug: "development", label: "Development" },
  { slug: "add-item", label: "Add item sketches" },
  { slug: "bank-picker", label: "Bank picker preview" },
  { slug: "bank-v2", label: "Bank page v2" },
  { slug: "category-widget", label: "Category widget" },
  { slug: "trend-widget", label: "Trend widget" },
  { slug: "exchange-rates", label: "Exchange rates" },
] as const;

export type AdminTabSlug = (typeof ADMIN_TABS)[number]["slug"];

export const ADMIN_HREF = "/settings/admin";

export function adminTabHref(slug: AdminTabSlug): string {
  return `${ADMIN_HREF}/${slug}`;
}
