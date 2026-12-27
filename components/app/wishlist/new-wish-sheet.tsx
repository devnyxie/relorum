"use client";

import { useEffect, useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InputGroup, InputGroupInput } from "@/components/ui/input-group";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Select } from "@/components/ui/select";
import { usePrimaryCurrency } from "@/lib/auth-context";
import { addDays, toISO } from "@/lib/domain";
import { toIconPatchBody, type IconSelection } from "@/lib/icon-selection";
import { numericInput } from "@/lib/numeric-input";
import { useCurrencyOptions } from "@/lib/use-currency-options";
import type { WishIdea } from "@/lib/wish-ideas";
import type { NewWish, Wish } from "@/lib/wishes-api";
import { DetailSheet } from "../detail-sheet";
import { IconPickerModal } from "../icon-picker-modal";
import { MoneyAddon } from "../money-addon";
import { SettingsRow, SettingsSection } from "../settings/settings-list";
import { SheetToolbar, useScrolled } from "../sheet-toolbar";
import { NoteField } from "../note-field";
import { NOTE_PLACEHOLDER } from "./wish-parts";
import { WishIcon } from "./wish-picture";
import { WishPhotoField } from "./wish-photo-field";

// Cooling-off presets: waiting a while before buying is the point of
// writing a wish down instead of buying it now.
const WAIT_DAYS = { none: 0, week: 7, month: 30 } as const;
type Wait = keyof typeof WAIT_DAYS;

// Creation only, mounted once with the other overlays; an existing wish is
// edited in its sheet. Re-seeds every time it opens, from an idea if given.
export function NewWishSheet({
  open,
  idea,
  onClose,
  onCreate,
}: {
  open: boolean;
  idea: WishIdea | null;
  onClose: () => void;
  onCreate: (input: NewWish, photo?: Blob) => Promise<Wish>;
}) {
  const primary = usePrimaryCurrency();
  const { scrolled, onScroll } = useScrolled();
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState(primary);
  const [url, setUrl] = useState("");
  const [notes, setNotes] = useState("");
  const [place, setPlace] = useState<"bottom" | "top">("bottom");
  const [wait, setWait] = useState<Wait>("none");
  const [icon, setIcon] = useState<{ iconKey?: string; customIconId?: string }>({});
  const [iconPickerOpen, setIconPickerOpen] = useState(false);
  const [photo, setPhoto] = useState<File | null>(null);
  const photoUrl = useMemo(() => (photo ? URL.createObjectURL(photo) : null), [photo]);
  useEffect(() => () => {
    if (photoUrl) URL.revokeObjectURL(photoUrl);
  }, [photoUrl]);
  const [busy, setBusy] = useState(false);
  const currencyOptions = useCurrencyOptions(currency);

  useEffect(() => {
    if (!open) return;
    setName(idea?.name ?? "");
    setAmount("");
    setCurrency(primary);
    setUrl("");
    setNotes("");
    setPlace("bottom");
    setWait("none");
    setIcon(idea ? { iconKey: idea.iconKey } : {});
    setPhoto(null);
  }, [open, primary, idea]);

  const price = amount.trim() === "" ? undefined : parseFloat(amount);
  const priceValid = price === undefined || (!Number.isNaN(price) && price > 0);
  const canSave = (name.trim() !== "" || photo !== null) && priceValid && !busy;

  async function handleSave() {
    if (!canSave) return;
    setBusy(true);
    try {
      await onCreate({
        name: name.trim() || undefined,
        url: url.trim() || undefined,
        notes: notes.trim() || undefined,
        top: place === "top",
        ...icon,
        decideAfter: wait === "none" ? undefined : toISO(addDays(new Date(), WAIT_DAYS[wait])),
        currency,
        price,
      }, photo ?? undefined);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't add it");
    } finally {
      setBusy(false);
    }
  }

  function handleIconSelect(selection: IconSelection) {
    setIcon(toIconPatchBody(selection));
    setIconPickerOpen(false);
  }

  return (
    <>
      <DetailSheet open={open} onOpenChange={(o) => !o && onClose()} title="New wish">
        <form
          className="flex min-h-0 min-w-0 flex-1 flex-col"
          onSubmit={(e) => {
            e.preventDefault();
            handleSave();
          }}
        >
          <div className="min-h-0 flex-1 overflow-y-auto" onScroll={onScroll}>
            <SheetToolbar
              scrolled={scrolled}
              onClose={onClose}
              leading={<span className="pl-2 text-footnote text-muted-foreground">New wish</span>}
            />
            <div className="mx-auto flex w-full max-w-xl flex-col gap-8 px-5 pb-8 pt-2 md:px-8">
              <WishPhotoField
                active={open}
                onPick={setPhoto}
                onRemove={() => setPhoto(null)}
                preview={photoUrl && <img src={photoUrl} alt="" className="max-h-[50vh] w-full object-cover" />}
              />
              <div className="flex items-center gap-4">
                <button
                  type="button"
                  onClick={() => setIconPickerOpen(true)}
                  aria-label="Choose icon"
                  className="shrink-0 rounded-2xl transition-transform active:scale-95"
                >
                  <WishIcon wish={icon} size="lg" />
                </button>
                <Input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={photo ? "Name (optional)" : "What do you want?"}
                  aria-label="Name"
                  autoComplete="off"
                  data-large-field
                  className="h-auto min-w-0 flex-1 border-0 bg-transparent px-0 py-1 text-title2 font-semibold tracking-tight shadow-none focus-visible:ring-0 md:text-title2 dark:bg-transparent"
                />
              </div>

              <SettingsSection footer={!priceValid ? <span className="text-destructive">Enter an amount above zero.</span> : "Optional, but it's how the wishlist knows when it fits."}>
                <SettingsRow label="Price">
                  <InputGroup className="w-44">
                    <MoneyAddon currency={currency} />
                    <InputGroupInput aria-label="Price" value={amount} {...numericInput("decimal", setAmount)} placeholder="0" />
                  </InputGroup>
                </SettingsRow>
                <SettingsRow label="Currency">
                  <Select
                    searchable
                    options={currencyOptions}
                    value={currency}
                    onChange={setCurrency}
                    searchPlaceholder="Search currencies"
                    className="w-44"
                  />
                </SettingsRow>
                <SettingsRow label="Link">
                  <Input
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                    placeholder="Where it's sold"
                    aria-label="Link"
                    inputMode="url"
                    autoComplete="off"
                    className="w-44 sm:w-56"
                  />
                </SettingsRow>
              </SettingsSection>

              <NoteField value={notes} onChange={setNotes} placeholder={NOTE_PLACEHOLDER} />

              <SettingsSection title="Place on your wishlist" footer="You can drag wishes into any order in the list view.">
                <div>
                  <SegmentedControl
                    value={place}
                    onChange={setPlace}
                    ariaLabel="Place on your wishlist"
                    options={[
                      { value: "bottom", label: "Bottom" },
                      { value: "top", label: "Top" },
                    ]}
                  />
                </div>
              </SettingsSection>

              <SettingsSection title="Wait before buying" footer="A pause helps tell a real want from an impulse. You can still buy it any time.">
                <div>
                  <SegmentedControl
                    value={wait}
                    onChange={setWait}
                    ariaLabel="Wait before buying"
                    options={[
                      { value: "none", label: "No wait" },
                      { value: "week", label: "A week" },
                      { value: "month", label: "30 days" },
                    ]}
                  />
                </div>
              </SettingsSection>
            </div>
          </div>

          <div className="flex shrink-0 justify-end border-t border-border bg-surface/80 px-5 pt-3 pb-[calc(0.75rem+var(--safe-area-bottom))] backdrop-blur-xl md:px-8">
            <Button type="submit" size="lg" disabled={!canSave} className="pointer-coarse:h-12 pointer-coarse:w-full pointer-coarse:text-subhead">
              {busy && <Loader2 className="size-4 animate-spin" />}
              Add to wishlist
            </Button>
          </div>
        </form>
      </DetailSheet>
      <IconPickerModal
        name={name}
        open={iconPickerOpen}
        onClose={() => setIconPickerOpen(false)}
        onSelect={handleIconSelect}
        currentIconKey={icon.iconKey}
        currentCustomIconId={icon.customIconId}
      />
    </>
  );
}
