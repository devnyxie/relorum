"use client";

import { notFound, useParams } from "next/navigation";
import { ADMIN_TABS } from "@/components/app/admin/admin-tabs";

export default function Page() {
  const { tab } = useParams<{ tab: string }>();
  const entry = ADMIN_TABS.find((t) => t.slug === tab);
  if (!entry) notFound();
  return <entry.Content />;
}
