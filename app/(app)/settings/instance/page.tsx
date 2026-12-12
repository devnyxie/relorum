import { redirect } from "next/navigation";
import { INSTANCE_TABS, instanceTabHref } from "@/components/app/instance/instance-tabs";

export default function Page() {
  redirect(instanceTabHref(INSTANCE_TABS[0].slug));
}
