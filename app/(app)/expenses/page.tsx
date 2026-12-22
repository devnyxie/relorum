import type { Metadata } from "next";
import { ExpensesApp } from "@/components/app/expenses-app";

export const metadata: Metadata = { title: "Expenses" };

export default function Page() {
  return <ExpensesApp />;
}
