"use client";

import { notFound, useParams } from "next/navigation";
import { INSTANCE_TABS } from "@/components/app/instance/instance-tabs";

export default function Page() {
  const { tab } = useParams<{ tab: string }>();
  const entry = INSTANCE_TABS.find((t) => t.slug === tab);
  if (!entry) notFound();
  return <entry.Content />;
}
