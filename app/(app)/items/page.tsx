import { redirect } from "next/navigation";

// Items was folded into Overview - keep old links/bookmarks working.
export default function Page() {
  redirect("/");
}
