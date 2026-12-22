"use client";

import { useAuth } from "@/lib/auth-context";
import { useAppState } from "@/lib/app-state";
import { saveWithFeedback } from "@/lib/save";
import { Switch } from "@/components/ui/switch";
import { RegionalSection } from "./regional-section";
import { NavigationSection } from "./navigation-section";
import { SettingsRow, SettingsSection } from "./settings-list";

export function PreferencesSection() {
  const { user, changePreferences } = useAuth();
  const { bankConnections } = useAppState();
  const prefs = user?.preferences;

  function toggle(key: "show_expenses_overview" | "share_categorization_corrections", label: string) {
    return (
      <Switch
        aria-label={label}
        checked={prefs?.[key] ?? true}
        disabled={!prefs}
        onCheckedChange={(checked) => saveWithFeedback(() => changePreferences({ [key]: checked }))}
      />
    );
  }

  return (
    <div className="flex flex-col gap-8">
      <RegionalSection />
      <NavigationSection />
      {bankConnections.length >= 2 && (
        <SettingsSection title="Expenses">
          <SettingsRow
            label="Show the Overview"
            description="A first tab with every bank together, converted to your primary currency. Off, Expenses opens on your first bank."
          >
            {toggle("show_expenses_overview", "Show the Overview")}
          </SettingsRow>
        </SettingsSection>
      )}
      <SettingsSection title="Categorization">
        <SettingsRow
          label="Share my category corrections"
          description="When you correct a transaction's category, the merchant name and the category you picked - never amounts - are shown to whoever runs this Relorum, so they can improve its rules."
        >
          {toggle("share_categorization_corrections", "Share my category corrections")}
        </SettingsRow>
      </SettingsSection>
    </div>
  );
}
