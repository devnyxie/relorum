import type { Metadata } from "next";
import { ItemsApp } from "@/components/app/items-app";

export const metadata: Metadata = { title: "Tracked" };

export default function Page() {
  return <ItemsApp />;
}
