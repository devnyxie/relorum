"use client";

import { Check, Minus } from "lucide-react";
import { SettingsRow, SettingsSection } from "@/components/app/settings/settings-list";
import { useAppState } from "@/lib/app-state";
import { useAuth } from "@/lib/auth-context";
import { bankLabel } from "@/lib/bank-api";
import { cn } from "@/lib/utils";
import { StepHeader } from "./step-parts";

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

export function DoneStep() {
  const { user } = useAuth();
  const { bankConnections, accounts, items, wishes } = useAppState();
  if (!user) return null;

  const accountNames = [
    ...bankConnections.map(bankLabel),
    ...accounts.filter((a) => a.kind === "manual").map((a) => a.name),
  ];
  const city = user.timezone.split("/").at(-1)?.replace(/_/g, " ") ?? user.timezone;
  const rows = [
    { label: "Profile", done: true, detail: `Totals in ${user.primary_currency}, days follow ${city} time.` },
    {
      label: "Accounts",
      done: accountNames.length > 0,
      detail:
        accountNames.length > 0
          ? accountNames.join(", ")
          : "None yet. Connect a bank or add one by hand in Settings → Banks & accounts.",
    },
    {
      label: "Tracked payments",
      done: items.length > 0,
      detail: items.length > 0 ? plural(items.length, "item", "items") : "None yet. Add one with + whenever you like.",
    },
    {
      label: "Wishlist",
      done: wishes.length > 0,
      detail: wishes.length > 0 ? plural(wishes.length, "wish", "wishes") : "Nothing yet. Add one from the Wishlist page.",
    },
  ];

  return (
    <>
      <StepHeader title="You're all set" description="Here's what's ready. Everything can be changed later in Settings." />
      <SettingsSection>
        {rows.map((row) => (
          <SettingsRow
            key={row.label}
            label={row.label}
            description={row.detail}
            leading={
              <span
                className={cn(
                  "flex size-7 shrink-0 items-center justify-center rounded-full",
                  row.done ? "bg-accent text-accent-foreground" : "bg-foreground/10 text-muted-foreground",
                )}
                aria-label={row.done ? "Done" : "Skipped"}
              >
                {row.done ? <Check className="size-3.5" /> : <Minus className="size-3.5" />}
              </span>
            }
          />
        ))}
      </SettingsSection>
    </>
  );
}
