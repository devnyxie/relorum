import Link from "next/link";
import { ChevronRight } from "lucide-react";

// What Home's and Expenses' wishlist widgets share.

export const WidgetTitle = () => <h2 className="text-caption2 font-medium uppercase tracking-widest text-faint">Wishlist</h2>;

export function WishlistLink({ children }: { children: React.ReactNode }) {
  return (
    <Link
      href="/wishlist"
      className="-my-2 -mr-2 flex h-11 items-center gap-0.5 rounded-lg px-2 text-footnote font-medium text-accent transition-colors active:bg-raised"
    >
      {children}
      <ChevronRight className="size-4" />
    </Link>
  );
}
