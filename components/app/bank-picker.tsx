"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronDown, ChevronRight, Landmark, Loader2, Plus, Search } from "lucide-react";
import { toast } from "sonner";
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Dialog, DialogBody, DialogClose, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Skeleton } from "@/components/ui/skeleton";
import { BANK_COUNTRY_OPTIONS, countryOption } from "@/components/app/country-options";
import { Select } from "@/components/ui/select";
import { updateCountry } from "@/lib/auth-api";
import { useAuth } from "@/lib/auth-context";
import { useInstanceStatus } from "@/lib/instance-api";
import { docsUrl } from "@/lib/links";
import { connectBank, listASPSPs } from "@/lib/bank-api";
import { bankDirectoryFor, TOP_BANKS_SHOWN, type BankDirectory, type BankTile } from "@/lib/bank-directory";
import { BANK_COUNTRIES, browserRegion, countryName } from "@/lib/regions";
import { cn } from "@/lib/utils";

// Picks a bank and hands off to its Enable Banking consent page, which
// sends the browser back to returnTo (Settings by default).
export function BankPicker({ returnTo }: { returnTo?: string } = {}) {
  const instance = useInstanceStatus();
  if (!instance) return null;
  if (!instance.features.bank) return <BankSyncNotSetUp />;
  return <ConnectableBankPicker returnTo={returnTo} />;
}

// Only true once the instance can actually connect banks.
export function EnableBankingNote({ className }: { className?: string }) {
  const instance = useInstanceStatus();
  if (!instance?.features.bank) return null;
  return (
    <p className={className}>Connected through Enable Banking, a licensed PSD2 provider. Relorum never sees your bank login.</p>
  );
}

// The instance has no Enable Banking app yet: only its owner can fix that.
function BankSyncNotSetUp() {
  const { user } = useAuth();
  return (
    <div className="flex flex-col items-start gap-1.5 text-footnote">
      <span className="font-medium text-foreground">Bank sync isn&apos;t set up on this Relorum</span>
      {user?.role === "owner" ? (
        <span className="text-muted-foreground">
          It needs a free Enable Banking app for your own accounts.{" "}
          <a href={docsUrl("install#bank-access")} target="_blank" rel="noreferrer" className="text-accent underline-offset-2 hover:underline">
            Set it up
          </a>
          , about 20 minutes.
        </span>
      ) : (
        <span className="text-muted-foreground">Ask whoever runs it to connect Enable Banking. Meanwhile, add accounts by hand below.</span>
      )}
    </div>
  );
}

function ConnectableBankPicker({ returnTo }: { returnTo?: string }) {
  const { user, refresh } = useAuth();
  const [chosenCountry, setChosenCountry] = useState<string | null>(null);
  const [directory, setDirectory] = useState<BankDirectory | null>(null);
  const [connectingName, setConnectingName] = useState<string | null>(null);

  // The user's country, even one no bank covers, so they're told so rather
  // than shown another country's banks; else the device's region, else Poland.
  const country = useMemo(
    () => chosenCountry ?? user?.country ?? [browserRegion()].find(isBankCountry) ?? "PL",
    [chosenCountry, user?.country],
  );

  useEffect(() => {
    if (!isBankCountry(country)) return;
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

  // The country also orders the user's bank list next time, so it's kept -
  // quietly, since browsing banks isn't a setting being edited.
  function changeCountry(next: string) {
    setChosenCountry(next);
    updateCountry(next)
      .then(refresh)
      .catch(() => {});
  }

  async function connect(tile: BankTile) {
    setConnectingName(tile.name);
    try {
      const { url } = await connectBank(tile.aspsp.name, tile.aspsp.country, returnTo);
      window.location.href = url;
    } catch {
      toast.error("Couldn't start bank connection");
      setConnectingName(null);
    }
  }

  return (
    <BankPickerView
      country={country}
      onCountryChange={changeCountry}
      directory={isBankCountry(country) ? directory : NO_BANKS}
      connectingName={connectingName}
      onConnect={connect}
    />
  );
}

const NO_BANKS: BankDirectory = { top: [], other: [] };

function isBankCountry(c: string | null | undefined): c is string {
  return !!c && (BANK_COUNTRIES as readonly string[]).includes(c);
}

// Same picker as a first connection, opened in place - no extra window.
export function AddAnotherBank({ returnTo }: { returnTo?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex flex-col gap-4">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex items-center gap-2 self-start text-footnote font-medium text-accent outline-none transition-opacity hover:opacity-80 focus-visible:underline"
      >
        <Plus className="size-4" aria-hidden />
        Add another bank
        <ChevronDown className={cn("size-3.5 transition-transform", !open && "-rotate-90")} aria-hidden />
      </button>
      {open && <BankPicker returnTo={returnTo} />}
    </div>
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
  const busy = connectingName !== null;
  const place = countryName(country);
  const fallback = directory && fallbackCopy(directory, place);

  return (
    <div className="@container flex flex-col gap-5">
      <Field>
        <FieldLabel htmlFor="bank-country">Bank country</FieldLabel>
        <Select searchable
          id="bank-country"
          className="sm:w-64"
          options={isBankCountry(country) ? BANK_COUNTRY_OPTIONS : [countryOption(country), ...BANK_COUNTRY_OPTIONS]}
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

          {fallback && (
            <section className="flex flex-col gap-2">
              <div className="flex flex-col gap-0.5">
                <h3 className="text-footnote font-medium text-foreground">{fallback.title}</h3>
                <p className="text-caption text-muted-foreground">{fallback.body}</p>
              </div>
              {directory.other.length > 0 && (
                <ul className="flex flex-col overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
                  <FallbackRow
                    icon={Search}
                    title={`Search all banks in ${place}`}
                    description={`${directory.other.length} more ${directory.other.length === 1 ? "bank" : "banks"}, including smaller and online-only ones`}
                    disabled={busy}
                    onClick={() => setSearchOpen(true)}
                  />
                </ul>
              )}
            </section>
          )}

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
    </div>
  );
}

// Null when the tiles already are every bank there is.
function fallbackCopy({ top, other }: BankDirectory, place: string): { title: string; body: string } | null {
  if (top.length === 0 && other.length === 0) {
    return { title: `No banks in ${place} yet`, body: "Enable Banking doesn't cover this country. Add your accounts by hand instead, and update their balance now and then." };
  }
  if (other.length === 0) return null;
  if (top.length === 0) {
    return { title: `Find your bank in ${place}`, body: "Search every bank we can connect to." };
  }
  return { title: "Didn't find your bank?", body: "Not every bank fits up there. Search the full list." };
}

// Two columns on narrow cards, five on wide ones, so ten tiles always fill
// whole rows; auto-rows-fr keeps every row as tall as the tallest tile.
function TileGrid({ children }: { children: React.ReactNode }) {
  return <ul className="grid auto-rows-fr grid-cols-2 gap-3 @lg:grid-cols-5">{children}</ul>;
}

export function BankLogo({ logo, size }: { logo: string | null; size: "tile" | "row" | "banner" }) {
  return (
    // Bank logos are only ever designed against white, so the swatch stays
    // white in both themes; its fixed box absorbs each logo's aspect ratio.
    <span
      className={cn(
        "flex shrink-0 items-center justify-center border border-black/5 bg-white",
        size === "tile" && "h-14 w-full rounded-lg p-2",
        size === "banner" && "h-14 w-28 rounded-lg px-3 py-2",
        size === "row" && "size-9 rounded-md p-1.5",
      )}
    >
      {logo ? (
        <img src={logo} alt="" className="max-h-full max-w-full object-contain" />
      ) : (
        <Landmark className={cn("text-neutral-400", size === "row" ? "size-4" : "size-6")} />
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
  disabled,
  onClick,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  description: string;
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
          <span className="text-footnote font-medium text-foreground">{title}</span>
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
