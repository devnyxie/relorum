import { Suspense } from "react";
import { SettingsApp } from "@/components/app/settings-app";

export default function Page() {
  return (
    <Suspense fallback={null}>
      <SettingsApp />
    </Suspense>
  );
}
