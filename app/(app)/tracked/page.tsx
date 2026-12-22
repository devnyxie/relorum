import type { Metadata } from "next";
import { Suspense } from "react";
import { ItemsApp } from "@/components/app/items-app";

export const metadata: Metadata = { title: "Tracked" };

export default function Page() {
  return (
    <Suspense>
      <ItemsApp />
    </Suspense>
  );
}
