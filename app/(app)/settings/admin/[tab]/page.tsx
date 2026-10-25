"use client";

import { notFound, useParams } from "next/navigation";
import type { AdminTabSlug } from "@/components/app/admin/admin-tabs";
import { AdminWaitlist } from "@/components/app/admin/waitlist";
import { AdminMerchantCategories } from "@/components/app/admin/merchant-categories";
import { AdminReportedTransactions } from "@/components/app/admin/reported-transactions";
import { AdminDevelopment } from "@/components/app/admin/development";
import { AdminAddItemSketches } from "@/components/app/admin/add-item-sketches";
import { AdminBankPickerPreview } from "@/components/app/admin/bank-picker-preview";
import { BankSection } from "@/components/app/settings/bank/bank-section";
import { AdminCategoryWidgetPreview } from "@/components/app/admin/category-widget-preview";
import { AdminTrendWidgetPreview } from "@/components/app/admin/trend-widget-preview";
import { AdminExchangeRates } from "@/components/app/admin/exchange-rates";

const TAB_CONTENT: Record<AdminTabSlug, React.ComponentType> = {
  waitlist: AdminWaitlist,
  "merchant-categories": AdminMerchantCategories,
  "reported-transactions": AdminReportedTransactions,
  development: AdminDevelopment,
  "add-item": AdminAddItemSketches,
  "bank-picker": AdminBankPickerPreview,
  "category-widget": AdminCategoryWidgetPreview,
  "trend-widget": AdminTrendWidgetPreview,
  "exchange-rates": AdminExchangeRates,
  // Same width as Settings, so the preview reads as the real page will.
  "bank-v2": () => (
    <div className="mx-auto w-full max-w-2xl p-6">
      <BankSection />
    </div>
  ),
};

export default function Page() {
  const { tab } = useParams<{ tab: string }>();
  const Content = TAB_CONTENT[tab as AdminTabSlug];
  if (!Content) notFound();
  return <Content />;
}
