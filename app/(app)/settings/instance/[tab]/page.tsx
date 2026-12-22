import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { INSTANCE_TABS } from "@/components/app/instance/instance-tabs";

type Props = { params: Promise<{ tab: string }> };

async function findTab(params: Props["params"]) {
  const { tab } = await params;
  return INSTANCE_TABS.find((t) => t.slug === tab);
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: (await findTab(params))?.label ?? "Not found" };
}

export default async function Page({ params }: Props) {
  const entry = await findTab(params);
  if (!entry) notFound();
  return <entry.Content />;
}
