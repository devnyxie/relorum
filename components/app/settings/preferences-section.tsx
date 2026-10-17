"use client";

import { useEffect, useMemo, useState } from "react";
import { useAppState } from "@/lib/app-state";
import { useAuth } from "@/lib/auth-context";
import { updateCategorizationOptIn } from "@/lib/auth-api";
import { saveWithFeedback } from "@/lib/save";
import { Switch } from "@/components/ui/switch";
import { RegionalSection } from "./regional-section";
import { SettingsRow, SettingsSection } from "./settings-list";

export function PreferencesSection() {
  const { user, refresh } = useAuth();
  const { bankConnections } = useAppState();
  const [shareCorrections, setShareCorrections] = useState(true);

  useEffect(() => {
    if (user) setShareCorrections(user.share_categorization_corrections);
  }, [user]);

  async function changeShareCorrections(checked: boolean) {
    setShareCorrections(checked);
    const ok = await saveWithFeedback(async () => {
      await updateCategorizationOptIn(checked);
      await refresh();
    });
    if (!ok) setShareCorrections(!checked);
  }

  // The server rejects a currency other than the bank's (no FX conversion
  // exists), so the select is locked to it while the accounts agree.
  const bankCurrencies = useMemo(
    () => Array.from(new Set(bankConnections.flatMap((c) => c.accounts.map((a) => a.currency)))),
    [bankConnections],
  );
  const lockedCurrency = bankCurrencies.length === 1 ? bankCurrencies[0] : null;

  return (
    <div className="flex flex-col gap-8">
      <RegionalSection user={user} lockedCurrency={lockedCurrency} refresh={refresh} />
      <SettingsSection title="Categorization">
        <SettingsRow
          label="Share my category corrections"
          description="Shares the merchant name and category you pick when you correct a transaction - never amounts - to improve auto-categorization."
        >
          <Switch
            aria-label="Share my category corrections"
            checked={shareCorrections}
            disabled={!user}
            onCheckedChange={changeShareCorrections}
          />
        </SettingsRow>
      </SettingsSection>
    </div>
  );
}
