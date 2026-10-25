"use client";

import { BankConnectionCard } from "@/components/app/bank-connection-card";
import { OtherAccountsSection } from "./other-accounts";

// Settings > Banks & accounts: connected banks, then the accounts the user
// keeps track of themselves.
export function BankSettings() {
  return (
    <div className="flex flex-col gap-8">
      <BankConnectionCard />
      <OtherAccountsSection />
    </div>
  );
}
