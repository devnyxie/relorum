"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/lib/auth-context";
import { useAppState } from "@/lib/app-state";
import { updateCategorizationOptIn, updateExpensesOverview } from "@/lib/auth-api";
import { saveWithFeedback } from "@/lib/save";
import { Switch } from "@/components/ui/switch";
import { RegionalSection } from "./regional-section";
import { SettingsRow, SettingsSection } from "./settings-list";

export function PreferencesSection() {
  const { user, refresh } = useAuth();
  const { bankConnections } = useAppState();
  const [shareCorrections, setShareCorrections] = useState(true);
  const [showOverview, setShowOverview] = useState(true);

  useEffect(() => {
    if (!user) return;
    setShareCorrections(user.share_categorization_corrections);
    setShowOverview(user.show_expenses_overview);
  }, [user]);

  async function changeShowOverview(checked: boolean) {
    setShowOverview(checked);
    const ok = await saveWithFeedback(async () => {
      await updateExpensesOverview(checked);
      await refresh();
    });
    if (!ok) setShowOverview(!checked);
  }

  async function changeShareCorrections(checked: boolean) {
    setShareCorrections(checked);
    const ok = await saveWithFeedback(async () => {
      await updateCategorizationOptIn(checked);
      await refresh();
    });
    if (!ok) setShareCorrections(!checked);
  }

  return (
    <div className="flex flex-col gap-8">
      <RegionalSection />
      {bankConnections.length >= 2 && (
        <SettingsSection title="Expenses">
          <SettingsRow
            label="Show the Overview"
            description="A first tab with every bank together, converted to your primary currency. Off, Expenses opens on your first bank."
          >
            <Switch
              aria-label="Show the Overview"
              checked={showOverview}
              disabled={!user}
              onCheckedChange={changeShowOverview}
            />
          </SettingsRow>
        </SettingsSection>
      )}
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
