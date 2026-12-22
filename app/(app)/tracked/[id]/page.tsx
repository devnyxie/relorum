import type { Metadata } from "next";
import { ItemDetailPage } from "@/components/app/item-detail-page";

export const metadata: Metadata = { title: "Tracked item" };

export default function Page() {
  return <ItemDetailPage />;
}
