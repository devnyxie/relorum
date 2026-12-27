import { PageMotion } from "@/components/app/nav/page-motion";

export default function Template({ children }: { children: React.ReactNode }) {
  return <PageMotion>{children}</PageMotion>;
}
