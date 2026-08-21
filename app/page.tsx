import { CalendarApp } from "@/components/jinsei/calendar-app";
import { ComingSoon } from "@/components/marketing/coming-soon";

export const dynamic = "force-dynamic";

export default function Page() {
  if (process.env.COMING_SOON === "true") {
    return <ComingSoon />;
  }

  return <CalendarApp />;
}
