import { redirect } from "next/navigation";

// Overview moved to "/" once it replaced Home - keep old links/bookmarks
// working.
export default function Page() {
  redirect("/");
}
