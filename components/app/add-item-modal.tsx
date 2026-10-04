"use client";

import { useEffect, useState } from "react";
import { ChevronDown, X } from "lucide-react";
import { useIsDesktop } from "@/lib/use-is-desktop";
import { CATEGORIES, TODAY, TYPE_META, formatPrice, toISO, type ItemType, type PlanningVisibility } from "@/lib/domain";
import {
  CUSTOM_INTERVAL_VALUE as CUSTOM_VALUE,
  ITEM_TYPE_OPTIONS,
  OBLIGATION_CADENCES,
  SUBSCRIPTION_CADENCES,
  type CreateItemDraft,
  type ItemBinding,
  type NewItemBasics,
} from "@/lib/items-api";
import { CATEGORY_ICONS, TYPE_ICON_FALLBACK } from "@/lib/icon-map";
import type { PaymentSeries } from "@/lib/bank-api";
import type { IconSelection } from "@/lib/icon-selection";
import { cn } from "@/lib/utils";
import { useAuth } from "@/lib/auth-context";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogClose, DialogBody } from "@/components/ui/dialog";
import { ItemIcon } from "./item-icon";
import { IconPickerModal } from "./icon-picker-modal";
import { Field } from "./item-form-field";
import { AddItemSeriesPicker } from "./add-item-series-picker";
import { AddItemManualFields, type ManualFieldsState } from "./add-item-manual-fields";
import { CategoryBindingPicker, KeywordBindingPicker } from "./item-binding-picker";

function seedFields(): ManualFieldsState {
  return {
    type: "consumable",
    category: CATEGORIES[0].name,
    page: "",
    anchorDate: toISO(TODAY),
    price: "",
    cadence: SUBSCRIPTION_CADENCES[1].value, // monthly
    customDays: "",
    rangeMinDays: "25",
    rangeMaxDays: "35",
  };
}

type Mode = "series" | "manual" | "category" | "keyword";

export function AddItemModal({
  open,
  onClose,
  onSave,
  onTrack,
  onTrackBinding,
  initialSeries,
}: {
  open: boolean;
  onClose: () => void;
  // Manual creation - see lib/items-api.ts's CreateItemDraft. iconSelection
  // is set when the user picked an icon via IconPickerModal before saving.
  onSave: (draft: CreateItemDraft, iconSelection?: IconSelection) => void;
  // Creates the item pre-linked to a payment_series in one step (see
  // lib/items-api.ts's trackPaymentSeries) - fired instead of onSave
  // whenever a series is selected, whether from the inline picker below or
  // seeded via initialSeries.
  onTrack: (seriesId: string, input: NewItemBasics, iconSelection?: IconSelection) => void;
  // The binding counterpart to onTrack - fired instead of onSave/onTrack
  // whenever a category/merchant/keyword binding is picked (see
  // lib/items-api.ts's createItemFromBinding).
  onTrackBinding: (binding: ItemBinding, input: NewItemBasics, iconSelection?: IconSelection) => void;
  // Preselects a series (e.g. opened from a "Track as item" suggestion card,
  // see payment-series-suggestions.tsx) instead of starting on the search
  // view - the same modal instance either way, not a second one.
  initialSeries?: PaymentSeries | null;
}) {
  const { user } = useAuth();
  const currency = user?.currency || "USD";

  // Manual is the universal fallback (always available, no bank connection
  // needed) and matches seedFields()'s own default type ("consumable") -
  // defaulting to the payment search here instead used to bury manual
  // entry behind a link for what's likely the more common case (physical
  // items have no payment series to find). initialSeries (opened from a
  // "Track as item" suggestion) still starts on its own series directly.
  const isDesktop = useIsDesktop();
  const [mode, setMode] = useState<Mode>(initialSeries ? "series" : "manual");
  const [selectedSeries, setSelectedSeries] = useState<PaymentSeries | null>(initialSeries ?? null);
  // The binding half of "what's selected" - set the moment a merchant/
  // category/keyword is picked, alongside a human label for the summary
  // card and default name (ItemBinding itself carries only the identifying
  // value the API needs, e.g. a merchant's id, not a display name).
  const [pendingBinding, setPendingBinding] = useState<ItemBinding | null>(null);
  const [pendingBindingLabel, setPendingBindingLabel] = useState("");
  const [name, setName] = useState(initialSeries?.displayName ?? "");
  const [fields, setFields] = useState<ManualFieldsState>(() => {
    const base = seedFields();
    if (initialSeries) {
      base.type = "obligation";
      if (CATEGORIES.some((c) => c.name === initialSeries.category)) base.category = initialSeries.category;
    }
    return base;
  });
  const [pendingIcon, setPendingIcon] = useState<IconSelection | undefined>(undefined);
  const [iconPickerOpen, setIconPickerOpen] = useState(false);
  const [planningVisibility, setPlanningVisibility] = useState<PlanningVisibility>("auto");

  function patchFields(patch: Partial<ManualFieldsState>) {
    setFields((prev) => ({ ...prev, ...patch }));
  }

  // The Dialog stays mounted across opens/closes now (so base-ui's
  // data-ending-style exit transition actually gets to play instead of the
  // whole tree vanishing with it - see components/ui/dialog.tsx), which
  // means this component's own state no longer resets for free on
  // remount. Re-seed everything from initialSeries the moment the dialog
  // opens, mirroring what a fresh mount used to give here.
  useEffect(() => {
    if (!open) return;
    setMode(initialSeries ? "series" : "manual");
    setSelectedSeries(initialSeries ?? null);
    setPendingBinding(null);
    setPendingBindingLabel("");
    setName(initialSeries?.displayName ?? "");
    setPendingIcon(undefined);
    setPlanningVisibility("auto");
    setFields(() => {
      const base = seedFields();
      if (initialSeries) {
        base.type = "obligation";
        if (CATEGORIES.some((c) => c.name === initialSeries.category)) base.category = initialSeries.category;
      }
      return base;
    });
  }, [open, initialSeries]);

  // Bank-detected payments are overwhelmingly recurring bills, not stock to
  // track - "obligation" is a better default here than plain Add's
  // "consumable", though either can still be changed before saving.
  function selectSeries(s: PaymentSeries) {
    setSelectedSeries(s);
    setName(s.displayName);
    patchFields({
      type: "obligation",
      category: CATEGORIES.some((c) => c.name === s.category) ? s.category : fields.category,
    });
  }

  function selectBinding(binding: ItemBinding, label: string) {
    setPendingBinding(binding);
    setPendingBindingLabel(label);
    setName(label);
    patchFields({ type: "obligation" });
  }

  function goManual() {
    setSelectedSeries(null);
    setPendingBinding(null);
    setMode("manual");
  }

  function goSearch() {
    setSelectedSeries(null);
    setPendingBinding(null);
    setMode("series");
  }

  function goCategory() {
    setSelectedSeries(null);
    setPendingBinding(null);
    setMode("category");
  }

  function goKeyword() {
    setSelectedSeries(null);
    setPendingBinding(null);
    setMode("keyword");
  }

  // Persistent, always-visible - replaces the old "Add manually instead" /
  // "Track a category instead" style links that buried 3 of the 4 entry
  // points behind text you'd only see after landing on the 4th. Switching
  // tabs mid-flow doesn't lose typed progress (name/fields persist across
  // mode changes; only the mode-specific selection state resets).
  const MODE_TABS: { key: Mode; label: string; onSelect: () => void }[] = [
    { key: "series", label: "Payment", onSelect: goSearch },
    { key: "manual", label: "Manual", onSelect: goManual },
    { key: "category", label: "Category", onSelect: goCategory },
    { key: "keyword", label: "Keyword", onSelect: goKeyword },
  ];

  const { type, category, page, anchorDate, price, cadence, customDays, rangeMinDays, rangeMaxDays } = fields;
  const isStockType = type === "consumable" || type === "durable";

  function resolvedIntervalDays(): number | null {
    if (cadence === CUSTOM_VALUE) {
      const n = parseInt(customDays, 10);
      return n > 0 ? n : null;
    }
    const opts = type === "obligation" ? OBLIGATION_CADENCES : SUBSCRIPTION_CADENCES;
    return opts.find((c) => c.value === cadence)?.days ?? null;
  }

  const parsedMinDays = rangeMinDays.trim() === "" ? null : parseInt(rangeMinDays, 10);
  const parsedMaxDays = rangeMaxDays.trim() === "" ? null : parseInt(rangeMaxDays, 10);
  const rangeValid =
    parsedMinDays !== null && parsedMinDays > 0 && parsedMaxDays !== null && parsedMaxDays >= parsedMinDays;

  const parsedPrice = price.trim() === "" ? null : Number(price);
  const priceValid = price.trim() === "" || (parsedPrice !== null && !Number.isNaN(parsedPrice) && parsedPrice >= 0);
  const intervalDays = resolvedIntervalDays();

  const showForm = mode === "manual" || selectedSeries != null || pendingBinding != null;

  const canSave =
    selectedSeries || pendingBinding
      ? name.trim().length > 0
      : mode === "manual" &&
        name.trim().length > 0 &&
        anchorDate.length > 0 &&
        priceValid &&
        (isStockType ? rangeValid : intervalDays !== null && parsedPrice !== null && parsedPrice >= 0);

  function handleSave() {
    if (!canSave) return;
    if (selectedSeries) {
      onTrack(selectedSeries.id, { itemName: name.trim(), itemType: type, category, planningVisibility }, pendingIcon);
      return;
    }
    if (pendingBinding) {
      onTrackBinding(
        pendingBinding,
        { itemName: name.trim(), itemType: type, category, planningVisibility },
        pendingIcon,
      );
      return;
    }
    const base = { name: name.trim(), category, page: page.trim() || undefined, anchorDate, planningVisibility };
    if (isStockType) {
      onSave(
        {
          type: type as "consumable" | "durable",
          ...base,
          intervalMinDays: parsedMinDays!,
          intervalMaxDays: parsedMaxDays!,
          price: parsedPrice ?? undefined,
        },
        pendingIcon,
      );
    } else {
      onSave(
        { type: type as "subscription" | "obligation", ...base, intervalDays: intervalDays!, price: parsedPrice ?? 0 },
        pendingIcon,
      );
    }
  }

  return (
    <>
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent size="md">
        <DialogHeader>
          <DialogTitle>{selectedSeries || pendingBinding ? "Track as item" : "Add item"}</DialogTitle>
          <DialogClose>
            <X className="h-4 w-4" />
          </DialogClose>
        </DialogHeader>

        {/* A fixed body height (not just a minimum) keeps the dialog's
            footprint stable across tabs - a short Category list vs. the
            full Manual form used to make the whole modal jump size on
            every switch. Tabs and the Save/Cancel row stay shrink-0; only
            the middle content area scrolls, so content that genuinely
            runs long never grows the dialog itself. */}
        <DialogBody className="h-150 max-md:h-[min(37.5rem,calc(100dvh-12rem))]">
          <div className="flex shrink-0 gap-1 rounded-lg border border-border p-1">
            {MODE_TABS.map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={tab.onSelect}
                className={cn(
                  "flex-1 rounded-md px-2.5 py-1.5 text-caption font-medium transition-colors",
                  mode === tab.key
                    ? "bg-accent/15 text-accent"
                    : "text-muted-foreground hover:bg-raised hover:text-foreground",
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto">
          {!showForm ? (
            <>
              {mode === "series" && (
                <AddItemSeriesPicker
                  itemType={type}
                  onSelect={selectSeries}
                  onTrackMerchant={(merchantId, label) => selectBinding({ kind: "merchant", merchantId }, label)}
                  autoFocusSearch={isDesktop === true}
                />
              )}

              {mode === "category" && <CategoryBindingPicker onSelect={selectBinding} />}

              {mode === "keyword" && (
                <KeywordBindingPicker
                  onSelect={selectBinding}
                  autoFocusSearch={isDesktop === true}
                  currency={currency}
                  submitLabel="Track this keyword"
                />
              )}
            </>
          ) : (
            <>
              <Field label="Name">
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setIconPickerOpen(true)}
                    aria-label="Choose icon"
                    className="shrink-0 rounded-lg transition-transform active:scale-95"
                  >
                    <ItemIcon
                      item={{
                        name: name || "Item",
                        category,
                        type,
                        iconKey: pendingIcon?.kind === "catalog" ? pendingIcon.iconKey : undefined,
                        customIconId: pendingIcon?.kind === "custom" ? pendingIcon.customIconId : undefined,
                      }}
                      size="md"
                    />
                  </button>
                  <input
                    // Autofocusing on mobile pops the keyboard and jumps
                    // the viewport the instant the sheet opens, before the
                    // user has even seen it - iOS's own forms avoid that.
                    autoFocus={mode === "manual" && !selectedSeries && isDesktop === true}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Toothpaste, Netflix…"
                    className="w-full rounded-md border border-border bg-card px-3 py-2 text-footnote text-foreground placeholder:text-faint focus:border-accent focus:outline-none"
                  />
                </div>
              </Field>

              {selectedSeries && (
                <div className="flex items-center gap-2.5 rounded-md border border-border bg-card/40 px-3 py-2">
                  <ItemIcon
                    item={{ name: selectedSeries.displayName, category: "Household", type: "obligation" }}
                    size="sm"
                    className="shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-caption text-muted-foreground">
                      Linked to {selectedSeries.displayName}
                    </div>
                    <div className="text-caption2 tabular-nums text-faint">
                      {selectedSeries.amountVaries ? "~" : ""}
                      {formatPrice(selectedSeries.amountMean, selectedSeries.currency)} ·{" "}
                      {selectedSeries.occurrenceCount}×
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={goSearch}
                    className="shrink-0 text-caption text-accent transition-[color,transform] hover:underline active:scale-[0.97]"
                  >
                    Change
                  </button>
                </div>
              )}

              {pendingBinding && (
                <div className="flex items-center gap-2.5 rounded-md border border-border bg-card/40 px-3 py-2">
                  <ItemIcon
                    item={{ name: pendingBindingLabel, category: "Household", type: "obligation" }}
                    size="sm"
                    className="shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-caption text-muted-foreground">
                      {pendingBinding.kind === "category" && `Tracking category: ${pendingBindingLabel}`}
                      {pendingBinding.kind === "merchant" && `Tracking merchant: ${pendingBindingLabel}`}
                      {pendingBinding.kind === "keyword" && `Tracking keyword: "${pendingBindingLabel}"`}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={goSearch}
                    className="shrink-0 text-caption text-accent transition-[color,transform] hover:underline active:scale-[0.97]"
                  >
                    Change
                  </button>
                </div>
              )}

              {/* Type/Category, as two compact pills rather than two
                  full-width labeled fields - the taxonomy is real but
                  doesn't deserve this much visual weight for something most
                  items only need set once. Each pill IS a native <select>,
                  just restyled smaller/rounder with an icon - not a custom
                  hover/selected control. Every custom hoverable
                  multi-button version tried here before (a segmented pill
                  row, then a card grid) kept reproducing a "wrong button
                  highlights" report that never showed up in direct
                  browser/DOM testing - rather than chase that mismatch
                  further, this keeps the real <select> as the interactive
                  element: the browser owns hover/focus/selection, not this
                  component. See docs/ideas/items-rework-plan.md's Phase 3
                  addendum. */}
              <div className="flex items-center gap-2">
                {(() => {
                  const TypeIcon = TYPE_ICON_FALLBACK[type];
                  const typeColor = TYPE_META[type].colorVar;
                  return (
                    <div className="relative inline-flex items-center">
                      <TypeIcon
                        className="pointer-events-none absolute left-2.5 h-3 w-3"
                        style={{ color: typeColor }}
                      />
                      <select
                        aria-label="Type"
                        value={type}
                        onChange={(e) => patchFields({ type: e.target.value as ItemType })}
                        className="appearance-none rounded-full border border-border py-1.5 pr-7 pl-7 text-caption font-medium text-foreground transition-colors focus:border-accent focus:outline-none"
                        style={{ backgroundColor: `color-mix(in oklab, ${typeColor} 14%, transparent)` }}
                      >
                        {ITEM_TYPE_OPTIONS.map(({ value: t }) => (
                          <option key={t} value={t} className="bg-popover">
                            {t[0].toUpperCase() + t.slice(1)}
                          </option>
                        ))}
                      </select>
                      <ChevronDown className="pointer-events-none absolute right-2 h-3 w-3 text-faint" />
                    </div>
                  );
                })()}

                {(() => {
                  const CategoryIcon = CATEGORY_ICONS[category] ?? TYPE_ICON_FALLBACK[type];
                  return (
                    <div className="relative inline-flex items-center">
                      <CategoryIcon className="pointer-events-none absolute left-2.5 h-3 w-3 text-muted-foreground" />
                      <select
                        aria-label="Category"
                        value={category}
                        onChange={(e) => patchFields({ category: e.target.value })}
                        className="appearance-none rounded-full border border-border bg-card py-1.5 pr-7 pl-7 text-caption font-medium text-foreground transition-colors focus:border-accent focus:outline-none"
                      >
                        {CATEGORIES.map((c) => (
                          <option key={c.id} value={c.name} className="bg-popover">
                            {c.name}
                          </option>
                        ))}
                      </select>
                      <ChevronDown className="pointer-events-none absolute right-2 h-3 w-3 text-faint" />
                    </div>
                  );
                })()}
              </div>

              <Field label="Show on Calendar & Due Soon">
                <div className="relative inline-flex items-center">
                  <select
                    aria-label="Planning visibility"
                    value={planningVisibility}
                    onChange={(e) => setPlanningVisibility(e.target.value as PlanningVisibility)}
                    className="appearance-none rounded-md border border-border bg-card py-1.5 pr-7 pl-3 text-caption font-medium text-foreground transition-colors focus:border-accent focus:outline-none"
                  >
                    <option value="auto" className="bg-popover">
                      Auto (recommended)
                    </option>
                    <option value="always" className="bg-popover">
                      Always
                    </option>
                    <option value="never" className="bg-popover">
                      Never
                    </option>
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-2 h-3 w-3 text-faint" />
                </div>
              </Field>

              {/* Height-animated: the manual field set (schedule/cost/page)
                  expands in when entering manual mode, collapses away the
                  moment a series is selected instead - motivated by the
                  mode switch itself, not decoration. motion-reduce disables
                  it entirely rather than leaving a instant-but-still-JS
                  layout jump. */}
              <div
                className={
                  mode === "manual"
                    ? "grid grid-rows-[1fr] gap-4 transition-[grid-template-rows] duration-200 ease-out motion-reduce:transition-none"
                    : "grid grid-rows-[0fr] transition-[grid-template-rows] duration-200 ease-out motion-reduce:transition-none"
                }
              >
                <div className="flex flex-col gap-4 overflow-hidden">
                  <AddItemManualFields
                    state={fields}
                    onChange={patchFields}
                    currency={currency}
                    priceError={!priceValid ? "Enter a valid amount" : undefined}
                    rangeError={isStockType && !rangeValid && rangeMinDays.trim() !== "" && rangeMaxDays.trim() !== "" ? "Max must be at least min" : undefined}
                  />
                </div>
              </div>
            </>
          )}
          </div>

          {showForm && (
            <div className="mt-1 flex shrink-0 gap-2">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 rounded-md border border-border py-2.5 text-footnote font-medium text-muted-foreground transition-colors hover:bg-raised"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!canSave}
                onClick={handleSave}
                className="flex-2 rounded-md bg-accent py-2.5 text-footnote font-medium text-accent-foreground shadow-sm transition-all hover:opacity-90 active:scale-[0.98] disabled:opacity-40 disabled:active:scale-100"
              >
                {selectedSeries || pendingBinding ? "Track" : "Save"}
              </button>
            </div>
          )}
        </DialogBody>
      </DialogContent>
    </Dialog>
    <IconPickerModal
      open={iconPickerOpen}
      onClose={() => setIconPickerOpen(false)}
      onSelect={setPendingIcon}
      currentIconKey={pendingIcon?.kind === "catalog" ? pendingIcon.iconKey : undefined}
      currentCustomIconId={pendingIcon?.kind === "custom" ? pendingIcon.customIconId : undefined}
    />
    </>
  );
}
