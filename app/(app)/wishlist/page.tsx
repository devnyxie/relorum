import type { Metadata } from "next";
import { WishlistApp } from "@/components/app/wishlist/wishlist-app";

export const metadata: Metadata = { title: "Wishlist" };

export default function Page() {
  return <WishlistApp />;
}
