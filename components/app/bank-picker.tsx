"use client";

import { useEffect, useMemo, useState } from "react";
import { Landmark, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { SearchableSelect, type SearchableOption } from "@/components/app/searchable-select";
import { useAuth } from "@/lib/auth-context";
import { connectBank, listASPSPs } from "@/lib/bank-api";
import { bankDirectoryFor, type BankDirectory, type BankTile } from "@/lib/bank-directory";
import { BANK_COUNTRIES, browserRegion, countryFlag, countryName } from "@/lib/regions";

const COUNTRY_OPTIONS: SearchableOption[] = BANK_COUNTRIES.map((code) => ({
  value: code,
  label: countryName(code),
  detail: code,
  leading: <span aria-hidden>{countryFlag(code)}</span>,
}));

// Picks a bank and hands off to its Enable Banking consent page.
export function BankPicker() {
  const { user } = useAuth();
  const [chosenCountry, setChosenCountry] = useState<string | null>(null);
  const [directory, setDirectory] = useState<BankDirectory | null>(null);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState<string | null>(null);
  const [connectingName, setConnectingName] = useState<string | null>(null);

  // The user's country, else the device's region, else Poland.
  const country = useMemo(() => {
    const supported = (c: string | null | undefined): c is string =>
      !!c && (BANK_COUNTRIES as readonly string[]).includes(c);
    return chosenCountry ?? [user?.country, browserRegion()].find(supported) ?? "PL";
  }, [chosenCountry, user?.country]);

  useEffect(() => {
    setLoading(true);
    setSearched(null);
    listASPSPs(country)
      .then((aspsps) => setDirectory(bankDirectoryFor(country, aspsps)))
      .catch(() => {
        toast.error("Couldn't reach the bank directory");
        setDirectory({ featured: [], others: [] });
      })
      .finally(() => setLoading(false));
  }, [country]);

  const connectable = useMemo(
    () =>
      directory
        ? [...directory.featured, ...directory.others].filter((t) => t.aspsp)
        : [],
    [directory],
  );
  const searchOptions = useMemo<SearchableOption[]>(
    () => connectable.map((t) => ({ value: t.name, label: t.name })),
    [connectable],
  );

  async function connect(tile: BankTile) {
    if (!tile.aspsp) return;
    setConnectingName(tile.name);
    try {
      const { url } = await connectBank(tile.aspsp.name, tile.aspsp.country);
      window.location.href = url;
    } catch {
      toast.error("Couldn't start bank connection");
      setConnectingName(null);
    }
  }

  const searchedTile = connectable.find((t) => t.name === searched);
  const busy = connectingName !== null;

  return (
    <div className="flex flex-col gap-4">
      <Field>
        <FieldLabel htmlFor="bank-country">Bank country</FieldLabel>
        <SearchableSelect
          id="bank-country"
          className="sm:w-64"
          options={COUNTRY_OPTIONS}
          value={country}
          onChange={setChosenCountry}
          searchPlaceholder="Search countries"
        />
      </Field>

      {loading || !directory ? (
        <div className="flex items-center gap-2 text-footnote text-muted-foreground">
          <Loader2 className="size-3.5 animate-spin" />
          Loading banks…
        </div>
      ) : connectable.length === 0 && directory.featured.length === 0 ? (
        <p className="text-footnote text-muted-foreground">No banks available.</p>
      ) : (
        <>
          {directory.featured.length > 0 && (
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {directory.featured.map((tile) => (
                <li key={tile.name}>
                  <FeaturedBankTile
                    tile={tile}
                    connecting={connectingName === tile.name}
                    disabled={busy || !tile.aspsp}
                    onConnect={() => connect(tile)}
                  />
                </li>
              ))}
            </ul>
          )}
          {connectable.length > 0 && (
            <Field>
              <FieldLabel htmlFor="bank-search">
                {directory.featured.length > 0 ? "Or find another bank" : "Your bank"}
              </FieldLabel>
              <div className="flex gap-2">
                <SearchableSelect
                  id="bank-search"
                  className="min-w-0 flex-1 sm:max-w-sm sm:flex-none sm:basis-80"
                  options={searchOptions}
                  value={searched}
                  onChange={setSearched}
                  placeholder={`${connectable.length} banks in ${countryName(country)}`}
                  searchPlaceholder="Search banks"
                />
                <Button
                  className="h-11"
                  disabled={!searchedTile || busy}
                  onClick={() => searchedTile && connect(searchedTile)}
                >
                  {searchedTile && connectingName === searchedTile.name ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    "Connect"
                  )}
                </Button>
              </div>
            </Field>
          )}
        </>
      )}
    </div>
  );
}

function FeaturedBankTile({
  tile,
  connecting,
  disabled,
  onConnect,
}: {
  tile: BankTile;
  connecting: boolean;
  disabled: boolean;
  onConnect: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onConnect}
      disabled={disabled}
      className="flex w-full flex-col items-center gap-3 rounded-xl bg-card p-4 text-center ring-1 ring-foreground/10 transition-colors hover:bg-raised disabled:cursor-not-allowed disabled:opacity-50"
    >
      {/* Bank logos are only ever designed against a white background, so
        this swatch stays white in both app themes - a fixed box also
        absorbs each logo's own aspect ratio, keeping every tile in a row
        reading as the same visual weight. */}
      <span className="flex h-14 w-full items-center justify-center rounded-lg border border-black/5 bg-white p-2">
        {tile.logo ? (
          <img src={tile.logo} alt={tile.name} className="max-h-10 max-w-full object-contain" />
        ) : (
          <Landmark className="size-6 text-neutral-400" />
        )}
      </span>
      <span className="text-caption font-medium text-foreground">
        {connecting ? (
          <span className="flex items-center gap-1.5">
            <Loader2 className="size-3.5 animate-spin" />
            Connecting…
          </span>
        ) : (
          tile.name
        )}
      </span>
    </button>
  );
}
