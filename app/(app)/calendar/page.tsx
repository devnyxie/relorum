import type { Metadata } from "next";
import { CalendarApp } from "@/components/app/calendar-app";

export const metadata: Metadata = { title: "Calendar" };

export default function Page() {
  return <CalendarApp />;
}
