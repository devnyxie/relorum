import type { Metadata } from "next";
import { SettingsIndex } from "@/components/app/settings/settings-index";

export const metadata: Metadata = { title: "Settings" };

export default function Page() {
  return <SettingsIndex />;
}
