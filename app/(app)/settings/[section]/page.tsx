import type { Metadata } from "next";
import { SettingsSectionPage } from "@/components/app/settings/settings-section";
import { SETTINGS_SECTIONS } from "@/lib/nav-items";

type Props = { params: Promise<{ section: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { section } = await params;
  return { title: SETTINGS_SECTIONS.find((s) => s.slug === section)?.label ?? "Not found" };
}

export default async function Page({ params }: Props) {
  const { section } = await params;
  return <SettingsSectionPage slug={section} />;
}
