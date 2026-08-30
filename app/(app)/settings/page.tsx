import { Suspense } from "react";
import { SettingsApp } from "@/components/jinsei/settings-app";

export default function Page() {
  return (
    <Suspense fallback={null}>
      <SettingsApp />
    </Suspense>
  );
}
