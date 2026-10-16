"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronRight, FileUp, Landmark, Loader2, Search } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Dialog, DialogBody, DialogClose, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Skeleton } from "@/components/ui/skeleton";
import { SearchableSelect, type SearchableOption } from "@/components/app/searchable-select";
import { StatementImportDialog } from "@/components/app/statement-import-dialog";
import { useAuth } from "@/lib/auth-context";
import { connectBank, listASPSPs } from "@/lib/bank-api";
import { bankDirectoryFor, TOP_BANKS_SHOWN, type BankDirectory, type BankTile } from "@/lib/bank-directory";
import { BANK_COUNTRIES, browserRegion, countryFlag, countryName } from "@/lib/regions";
import { cn } from "@/lib/utils";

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
  const [connectingName, setConnectingName] = useState<string | null>(null);

  // The user's country, else the device's region, else Poland.
  const country = useMemo(() => {
    const supported = (c: string | null | undefined): c is string =>
      !!c && (BANK_COUNTRIES as readonly string[]).includes(c);
    return chosenCountry ?? [user?.country, browserRegion()].find(supported) ?? "PL";
  }, [chosenCountry, user?.country]);

  useEffect(() => {
    let current = true;
    setDirectory(null);
    listASPSPs(country)
      .then((aspsps) => current && setDirectory(bankDirectoryFor(country, aspsps)))
      .catch(() => {
        if (!current) return;
        toast.error("Couldn't reach the bank directory");
        setDirectory({ top: [], other: [] });
      });
    return () => {
      current = false;
    };
  }, [country]);

  async function connect(tile: BankTile) {
    setConnectingName(tile.name);
    try {
      const { url } = await connectBank(tile.aspsp.name, tile.aspsp.country);
      window.location.href = url;
    } catch {
      toast.error("Couldn't start bank connection");
      setConnectingName(null);
    }
  }

  return (
    <BankPickerView
      country={country}
      onCountryChange={setChosenCountry}
      directory={directory}
      connectingName={connectingName}
      onConnect={connect}
    />
  );
}

export function BankPickerView({
  country,
  onCountryChange,
  directory,
  connectingName,
  onConnect,
}: {
  country: string;
  onCountryChange: (country: string) => void;
  directory: BankDirectory | null;
  connectingName: string | null;
  onConnect: (tile: BankTile) => void;
}) {
  const [searchOpen, setSearchOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const busy = connectingName !== null;
  const place = countryName(country);
  const fallback = directory && fallbackCopy(directory, place);

  return (
    <div className="@container flex flex-col gap-5">
      <Field>
        <FieldLabel htmlFor="bank-country">Bank country</FieldLabel>
        <SearchableSelect
          id="bank-country"
          className="sm:w-64"
          options={COUNTRY_OPTIONS}
          value={country}
          onChange={onCountryChange}
          searchPlaceholder="Search countries"
          disabled={busy}
        />
      </Field>

      {directory === null ? (
        <TileGrid>
          {Array.from({ length: TOP_BANKS_SHOWN }, (_, i) => (
            <li key={i} className="flex">
              <Skeleton className="h-30 w-full rounded-xl" />
            </li>
          ))}
        </TileGrid>
      ) : (
        <>
          {directory.top.length > 0 && (
            <TileGrid>
              {directory.top.map((tile) => (
                <li key={tile.name} className="flex">
                  <BankTileButton
                    tile={tile}
                    connecting={connectingName === tile.name}
                    disabled={busy}
                    onConnect={() => onConnect(tile)}
                  />
                </li>
              ))}
            </TileGrid>
          )}

          <section className="flex flex-col gap-2">
            <div className="flex flex-col gap-0.5">
              <h3 className="text-footnote font-medium text-foreground">{fallback?.title}</h3>
              <p className="text-caption text-muted-foreground">{fallback?.body}</p>
            </div>
            <ul className="flex flex-col overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
              {directory.other.length > 0 && (
                <FallbackRow
                  icon={Search}
                  title={`Search all banks in ${place}`}
                  description={`${directory.other.length} more ${directory.other.length === 1 ? "bank" : "banks"}, including smaller and online-only ones`}
                  disabled={busy}
                  onClick={() => setSearchOpen(true)}
                />
              )}
              <FallbackRow
                icon={FileUp}
                title="Import a statement"
                description="Upload a CSV, OFX or MT940 export from your bank's app or website"
                badge="Coming soon"
                disabled={busy}
                onClick={() => setImportOpen(true)}
              />
            </ul>
          </section>

          <BankSearchDialog
            open={searchOpen}
            onOpenChange={setSearchOpen}
            place={place}
            banks={directory.other}
            connectingName={connectingName}
            onConnect={onConnect}
          />
        </>
      )}

      <StatementImportDialog open={importOpen} onOpenChange={setImportOpen} />
    </div>
  );
}

function fallbackCopy({ top, other }: BankDirectory, place: string): { title: string; body: string } {
  if (top.length === 0 && other.length === 0) {
    return {
      title: `We can't connect to banks in ${place} yet`,
      body: "You can still bring your transactions in from a file exported from your bank.",
    };
  }
  if (top.length === 0) {
    return {
      title: `Find your bank in ${place}`,
      body: "Search every bank we can connect to, or bring your transactions in from a file.",
    };
  }
  if (other.length === 0) {
    return {
      title: "Didn't find your bank?",
      body: `Those are all the banks we can connect to in ${place} so far. You can still bring your transactions in from a file.`,
    };
  }
  return {
    title: "Didn't find your bank?",
    body: "Not every bank fits up there. Search the full list, or bring your transactions in from a file.",
  };
}

// Two columns on narrow cards, five on wide ones, so ten tiles always fill
// whole rows; auto-rows-fr keeps every row as tall as the tallest tile.
function TileGrid({ children }: { children: React.ReactNode }) {
  return <ul className="grid auto-rows-fr grid-cols-2 gap-3 @lg:grid-cols-5">{children}</ul>;
}

export function BankLogo({ logo, size }: { logo: string | null; size: "tile" | "row" }) {
  return (
    // Bank logos are only ever designed against white, so the swatch stays
    // white in both themes; its fixed box absorbs each logo's aspect ratio.
    <span
      className={cn(
        "flex shrink-0 items-center justify-center border border-black/5 bg-white",
        size === "tile" ? "h-14 w-full rounded-lg p-2" : "size-9 rounded-md p-1.5",
      )}
    >
      {logo ? (
        <img src={logo} alt="" className="max-h-full max-w-full object-contain" />
      ) : (
        <Landmark className={cn("text-neutral-400", size === "tile" ? "size-6" : "size-4")} />
      )}
    </span>
  );
}

function BankTileButton({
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
      title={tile.name}
      className="flex w-full flex-col items-center gap-2.5 rounded-xl bg-card p-3 text-center ring-1 ring-foreground/10 transition-colors hover:bg-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
    >
      <BankLogo logo={tile.logo} size="tile" />
      <span className="flex flex-1 items-center text-caption font-medium leading-tight text-foreground">
        {connecting ? (
          <span className="flex items-center gap-1.5">
            <Loader2 className="size-3.5 animate-spin" />
            Connecting…
          </span>
        ) : (
          <span className="line-clamp-2">{tile.name}</span>
        )}
      </span>
    </button>
  );
}

function FallbackRow({
  icon: Icon,
  title,
  description,
  badge,
  disabled,
  onClick,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  description: string;
  badge?: string;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <li className="border-b border-border/60 last:border-b-0">
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        className="flex w-full items-center gap-3 px-3 py-3 text-left transition-colors hover:bg-raised focus-visible:bg-raised focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50"
      >
        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
          <Icon className="size-4" />
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex items-center gap-2">
            <span className="text-footnote font-medium text-foreground">{title}</span>
            {badge && <Badge variant="secondary">{badge}</Badge>}
          </span>
          <span className="text-caption text-muted-foreground">{description}</span>
        </span>
        <ChevronRight className="size-4 shrink-0 text-faint" />
      </button>
    </li>
  );
}

function BankSearchDialog({
  open,
  onOpenChange,
  place,
  banks,
  connectingName,
  onConnect,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  place: string;
  banks: BankTile[];
  connectingName: string | null;
  onConnect: (tile: BankTile) => void;
}) {
  const busy = connectingName !== null;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="md">
        <DialogHeader>
          <DialogTitle>Banks in {place}</DialogTitle>
          <DialogClose />
        </DialogHeader>
        <DialogBody>
          <Command className="bg-transparent p-0">
            <CommandInput placeholder="Search banks" />
            <CommandList className="mt-2 max-h-[55dvh]">
              <CommandEmpty>
                No bank by that name. You can still import a statement instead.
              </CommandEmpty>
              {banks.map((tile) => (
                <CommandItem
                  key={`${tile.aspsp.country}:${tile.aspsp.name}`}
                  value={`${tile.name} ${tile.aspsp.country}`}
                  disabled={busy}
                  onSelect={() => onConnect(tile)}
                  className="gap-3 py-2"
                >
                  <BankLogo logo={tile.logo} size="row" />
                  <span className="min-w-0 flex-1 truncate">{tile.name}</span>
                  {connectingName === tile.name && <Loader2 className="size-4 animate-spin text-muted-foreground" />}
                </CommandItem>
              ))}
            </CommandList>
          </Command>
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
