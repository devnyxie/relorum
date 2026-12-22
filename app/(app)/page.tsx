import type { Metadata } from "next";
import { HomeApp } from "@/components/app/home-app";

export const metadata: Metadata = { title: "Home" };

export default function Page() {
  return <HomeApp />;
}
