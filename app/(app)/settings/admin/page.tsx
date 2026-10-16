import { redirect } from "next/navigation";
import { ADMIN_TABS, adminTabHref } from "@/components/app/admin/admin-tabs";

export default function Page() {
  redirect(adminTabHref(ADMIN_TABS[0].slug));
}
