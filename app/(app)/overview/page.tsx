import { redirect } from "next/navigation";

// Legacy "Overview" URL - keep old links/bookmarks working. Home ("/") is
// the closest match to what "Overview" used to mean.
export default function Page() {
  redirect("/");
}
