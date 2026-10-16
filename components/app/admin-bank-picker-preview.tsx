"use client";

import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Card, CardContent } from "@/components/ui/card";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { BankPickerView } from "@/components/app/bank-picker";
import { listASPSPs, type ASPSP } from "@/lib/bank-api";
import { rankedBanks, REVOLUT } from "@/lib/bank-brands";
import { bankDirectoryFor, type BankTile } from "@/lib/bank-directory";

type Source = "preview" | "live";

// Production stand-in: every ranked bank listed the way Enable Banking's
// production directory would list it, on top of this account's real list.
function productionLike(country: string, live: ASPSP[]): ASPSP[] {
  const ranked = rankedBanks(country).map((bank) => ({
    name: bank.name,
    country: bank === REVOLUT ? "LT" : country,
    logo: "",
    bic: "",
    beta: false,
  }));
  const names = new Set(ranked.map((a) => a.name));
  return [...ranked, ...live.filter((a) => !names.has(a.name))];
}

// The Settings bank picker, fed either this account's live (sandbox)
// directory or a production-like one. Nothing here connects.
export function AdminBankPickerPreview() {
  const [country, setCountry] = useState("PL");
  const [source, setSource] = useState<Source>("preview");
  const [live, setLive] = useState<{ country: string; aspsps: ASPSP[] } | null>(null);

  useEffect(() => {
    let current = true;
    listASPSPs(country)
      .then((aspsps) => current && setLive({ country, aspsps }))
      .catch(() => {
        if (!current) return;
        toast.error("Couldn't reach the bank directory");
        setLive({ country, aspsps: [] });
      });
    return () => {
      current = false;
    };
  }, [country]);

  const directory = useMemo(() => {
    if (live?.country !== country) return null;
    return bankDirectoryFor(country, source === "preview" ? productionLike(country, live.aspsps) : live.aspsps);
  }, [live, country, source]);

  function connect(tile: BankTile) {
    toast(`Would connect to ${tile.name}`, {
      description: `Enable Banking ASPSP "${tile.aspsp.name}" (${tile.aspsp.country})`,
    });
  }

  return (
    <main className="relative flex min-w-0 flex-1 flex-col overflow-auto bg-background">
      <div className="flex shrink-0 items-center justify-between border-b border-border px-6 py-4">
        <h1 className="text-headline font-medium tracking-tight text-foreground">Bank picker preview</h1>
      </div>

      <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-4 p-6 pb-24">
        <p className="text-callout text-muted-foreground">
          The bank picker from Settings. Production preview shows the layout real users get; the sandbox account
          only lists a handful of banks per country.
        </p>
        <div className="sm:w-80">
          <SegmentedControl
            ariaLabel="Directory"
            value={source}
            onChange={setSource}
            options={[
              { value: "preview", label: "Production preview" },
              { value: "live", label: "Live (sandbox)" },
            ]}
          />
        </div>
        <Card>
          <CardContent>
            <BankPickerView
              country={country}
              onCountryChange={setCountry}
              directory={directory}
              connectingName={null}
              onConnect={connect}
            />
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
