"use client";

import { PageHeader } from "@/components/app/page-header";
import { BankConnectionCard } from "@/components/app/bank-connection-card";
import { useAppState } from "@/lib/app-state";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Loader2,
  LogOut,
  Mail,
  ShieldCheck,
  Tag,
  User as UserIcon,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { updateCategorizationOptIn } from "@/lib/auth-api";
import { RegionalSettings } from "@/components/app/regional-settings";
import { TagsSettingsSection } from "@/components/app/tags-settings-section";
import { CustomIconsSettingsSection } from "@/components/app/custom-icons-settings-section";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { useAuth } from "@/lib/auth-context";

export function SettingsApp() {
  const { user, refresh, logout } = useAuth();
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);

  async function handleSignOut() {
    setSigningOut(true);
    try {
      await logout();
      router.push("/marketing");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to sign out");
      setSigningOut(false);
    }
  }

  const { bankConnections } = useAppState();

  const [categorizationOptIn, setCategorizationOptIn] = useState(true);
  const [savingCategorizationOptIn, setSavingCategorizationOptIn] =
    useState(false);
  const categorizationCheckboxDisabled = savingCategorizationOptIn || !user;

  useEffect(() => {
    if (!user) return;
    setCategorizationOptIn(user.share_categorization_corrections);
  }, [user]);

  async function handleCategorizationOptInChange(checked: boolean) {
    const previous = categorizationOptIn;
    setCategorizationOptIn(checked);
    setSavingCategorizationOptIn(true);
    try {
      await updateCategorizationOptIn(checked);
      await refresh();
    } catch {
      toast.error("Couldn't update this setting");
      setCategorizationOptIn(previous);
    } finally {
      setSavingCategorizationOptIn(false);
    }
  }

  // The server rejects a currency other than the bank's (no FX conversion
  // exists), so the select is locked to it while the accounts agree.
  const bankCurrencies = useMemo(
    () =>
      Array.from(
        new Set(bankConnections.flatMap((c) => c.accounts.map((a) => a.currency))),
      ),
    [bankConnections],
  );
  const lockedCurrency = bankCurrencies.length === 1 ? bankCurrencies[0] : null;

  return (
    <main className="relative flex min-h-0 min-w-0 flex-1 flex-col bg-background">
      <PageHeader title="Settings" />

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-2xl p-6 animate-fade-in">
          <section className="mb-10 last:mb-0">
            <h2 className="mb-3 text-caption2 font-medium uppercase tracking-widest text-faint">
              Account
            </h2>
            <div className="flex flex-col gap-6">
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <UserIcon className="size-4 text-muted-foreground" />
                    Profile
                  </CardTitle>
                  {user?.email && (
                    <CardDescription className="flex items-center gap-1.5">
                      <Mail className="size-3.5 text-faint" />
                      {user.email}
                    </CardDescription>
                  )}
                  <CardAction>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={handleSignOut}
                      disabled={signingOut}
                    >
                      {signingOut ? (
                        <Loader2 className="size-3.5 animate-spin" />
                      ) : (
                        <LogOut className="size-3.5" />
                      )}
                      Sign out
                    </Button>
                  </CardAction>
                </CardHeader>
              </Card>
            </div>
          </section>

          <section className="mb-10 last:mb-0">
            <h2 className="mb-3 text-caption2 font-medium uppercase tracking-widest text-faint">
              Preferences
            </h2>
            <div className="flex flex-col gap-6">
              <RegionalSettings user={user} lockedCurrency={lockedCurrency} refresh={refresh} />

              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Tag className="size-4 text-muted-foreground" />
                    Help improve categorization
                  </CardTitle>
                  <CardDescription>
                    Shares the merchant name and category you pick when you
                    manually correct a transaction on the Expenses page — never
                    amounts — to help improve auto-categorization.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <label className="flex items-center gap-2 text-footnote text-foreground">
                    <input
                      type="checkbox"
                      checked={categorizationOptIn}
                      disabled={categorizationCheckboxDisabled}
                      onChange={(e) =>
                        handleCategorizationOptInChange(e.target.checked)
                      }
                      className="size-4 rounded border-border accent-accent disabled:opacity-60"
                      // Same Firefox-only hydration mismatch as the Re-categorize
                      // button in expenses-app.tsx: Firefox restores a form
                      // control's disabled/focus DOM state from the previous page
                      // load across a refresh, racing ahead of the fresh SSR
                      // markup - harmless, not caused by our own state timing.
                      suppressHydrationWarning
                    />
                    Share my category corrections
                  </label>
                </CardContent>
              </Card>
            </div>
          </section>

          <section className="mb-10 last:mb-0">
            <h2 className="mb-3 text-caption2 font-medium uppercase tracking-widest text-faint">
              Money
            </h2>
            <div className="flex flex-col gap-6">
              <BankConnectionCard />
            </div>
          </section>

          <TagsSettingsSection />
          <CustomIconsSettingsSection />

          {user?.is_admin && (
            <section className="mb-10 last:mb-0">
              <h2 className="mb-3 text-caption2 font-medium uppercase tracking-widest text-faint">
                Admin
              </h2>
              <div className="flex flex-col gap-6">
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <ShieldCheck className="size-4 text-muted-foreground" />
                      Admin
                    </CardTitle>
                    <CardDescription>
                      Manage waitlist signups, merchant categorization rules,
                      reported transactions, and developer tools.
                    </CardDescription>
                    <CardAction>
                      <Button size="sm" onClick={() => router.push("/admin")}>
                        Open Admin Panel
                      </Button>
                    </CardAction>
                  </CardHeader>
                </Card>
              </div>
            </section>
          )}
        </div>
      </div>
    </main>
  );
}
