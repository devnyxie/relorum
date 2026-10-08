import { Suspense } from "react";
import { ItemsApp } from "@/components/app/items-app";

export default function Page() {
  return (
    <Suspense>
      <ItemsApp />
    </Suspense>
  );
}
