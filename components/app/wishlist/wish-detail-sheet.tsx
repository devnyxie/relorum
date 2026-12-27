"use client";

import { useState } from "react";
import { CircleStop, ExternalLink, PiggyBank, ShoppingBag, Trash2, Undo2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { Select } from "@/components/ui/select";
import { useAppState } from "@/lib/app-state";
import { formatPrice, toISO, withYear } from "@/lib/domain";
import { toIconPatchBody, type IconSelection } from "@/lib/icon-selection";
import { saveWithFeedback } from "@/lib/save";
import { useConfirm } from "@/lib/use-confirm";
import { useCurrencyOptions } from "@/lib/use-currency-options";
import { cn } from "@/lib/utils";
import { priceChange } from "@/lib/wish-afford";
import { wishPaceCaption } from "@/lib/wish-pace";
import { currentPrice, stageOf, wishFields, wishName, wishPhotos, type Wish, type WishFields } from "@/lib/wishes-api";
import { AnimatedNumber } from "../animated-number";
import { ApproxPrimary } from "../approx-primary";
import { AutosaveText, editableValueClass } from "../autosave-field";
import { DateField } from "../date-field";
import { DetailCover } from "../detail-cover";
import { DetailHero, DetailIdentity, DetailTypeLabel } from "../detail-layout";
import { DetailSheet } from "../detail-sheet";
import { IconPickerModal } from "../icon-picker-modal";
import { AutosaveNoteField } from "../note-field";
import { SettingsRow, SettingsSection } from "../settings/settings-list";
import { SheetToolbar, useScrolled } from "../sheet-toolbar";
import { affordSentence, NOTE_PLACEHOLDER, useAffordability } from "./wish-parts";
import { washColor, WishIcon } from "./wish-picture";
import { wishSegments } from "./wish-holdings";
import { WishProgressBar } from "./wish-progress-bar";
import { BoughtSection, BuyPicker, PaidHero } from "./wish-purchase";
import { useHoldingsEditor, useSetTotal, WishSaving } from "./wish-saving";

// Mounted once with the other overlays and toggled; pass a retained wish so
// its content survives the exit transition.
export function WishDetailSheet({ open, wish, onClose }: { open: boolean; wish: Wish | null; onClose: () => void }) {
  return (
    <DetailSheet open={open && wish !== null} onOpenChange={(o) => !o && onClose()} title={wish ? wishName(wish) : "Wish"}>
      {wish && <WishDetailBody key={wish.id} wish={wish} open={open} onClose={onClose} />}
    </DetailSheet>
  );
}

function stageLabel(wish: Wish) {
  switch (wish.outcome?.kind ?? stageOf(wish)) {
    case "bought":
      return { label: "Bought", color: "var(--chart-balance)" };
    case "dropped":
      return { label: "Let go", color: "var(--muted-foreground)" };
    case "saving":
      return { label: "Saving", color: "var(--set-aside)" };
    default:
      return { label: "Wanted", color: "var(--accent)" };
  }
}

function WishDetailBody({ wish, open, onClose }: { wish: Wish; open: boolean; onClose: () => void }) {
  const { updateWish, dropWish, reopenWish, stopSaving, deleteWish, setWishPhoto, removeWishPhoto, money, accounts } = useAppState();
  const { confirm, dialog } = useConfirm();
  const { scrolled, onScroll } = useScrolled();
  const [iconPickerOpen, setIconPickerOpen] = useState(false);
  const holdings = useHoldingsEditor();
  const { setTotal, dialog: totalDialog } = useSetTotal(wish);
  const afford = useAffordability(wish);
  const stage = stageOf(wish);
  // A wanted wish keeps the saving tools out of the way until asked for.
  const [savingShown, setSavingShown] = useState(stage === "saving");
  const price = currentPrice(wish);
  const change = priceChange(wish);
  const progress = parseFloat(wish.progress);
  const { currency } = wish;
  const called = wish.name ?? "this wish";

  const save = (overrides: Partial<WishFields>) => updateWish(wish.id, { ...wishFields(wish), ...overrides });

  async function handleDelete() {
    const ok = await confirm({
      title: `Delete ${called}?`,
      description: progress > 0 && !wish.outcome ? "What's set aside for it becomes free again. This can't be undone." : "This can't be undone.",
      confirmLabel: "Delete",
      destructive: true,
    });
    if (ok) {
      onClose();
      deleteWish(wish.id);
    }
  }

  async function handleLetGo() {
    const ok = await confirm({
      title: `Let go of ${called}?`,
      description: `You've decided you don't want it: it moves to Done, counted as money kept${progress > 0 ? `, and the ${formatPrice(progress, currency)} set aside becomes free again` : ""}. You can put it back on the wishlist any time.`,
      confirmLabel: "Let it go",
    });
    if (ok) dropWish(wish.id);
  }

  async function handleStopSaving() {
    const ok = await confirm({
      title: `Stop saving for ${called}?`,
      description: `${progress > 0 ? `The ${formatPrice(progress, currency)} set aside becomes free again` : "Nothing more is set aside"}${wish.schedule?.active ? " and auto-save turns off" : ""}. It stays on your wishlist as wanted.`,
      confirmLabel: "Stop saving",
    });
    if (ok && (await stopSaving(wish.id))) setSavingShown(false);
  }

  function handleIconSelect(selection: IconSelection) {
    saveWithFeedback(() => save(toIconPatchBody(selection)));
    setIconPickerOpen(false);
  }

  const caption = stage === "done" ? undefined : [wishPaceCaption(wish, accounts), affordSentence(afford, money?.currency ?? "")].filter(Boolean).join(" ");

  return (
    <div className="flex min-w-0 flex-1 flex-col overflow-y-auto" onScroll={onScroll}>
      {dialog}
      {totalDialog}
      <SheetToolbar
        scrolled={scrolled}
        overCover={!wish.photo}
        onClose={onClose}
        leading={null}
        menu={
          <>
            {stage === "done" ? (
              <DropdownMenuItem onClick={() => reopenWish(wish.id)}>
                <Undo2 />
                Back on the wishlist
              </DropdownMenuItem>
            ) : (
              <>
                {stage === "saving" && (
                  <DropdownMenuItem onClick={handleStopSaving}>
                    <CircleStop />
                    Stop saving
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem onClick={handleLetGo}>
                  <X />
                  Let it go
                </DropdownMenuItem>
              </>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onClick={handleDelete}>
              <Trash2 />
              Delete
            </DropdownMenuItem>
          </>
        }
      />
      <DetailCover
        photo={wish.photo ? { ...wish.photo, src: wishPhotos.url(wish.id, wish.photo, "full") } : null}
        color={washColor(wish)}
        active={open}
        onSet={(file) => setWishPhoto(wish.id, file)}
        onRemove={() => removeWishPhoto(wish.id)}
        className={cn(wish.photo && "mx-5 w-[calc(100%-2.5rem)] md:mx-8 md:w-[calc(100%-4rem)]")}
      />
      <div className={cn("mx-auto flex w-full max-w-xl flex-col gap-7 px-5 pb-8 md:px-8", wish.photo && "pt-5")}>
        <DetailIdentity
          underFrame={!!wish.photo}
          icon={
            <button
              type="button"
              onClick={() => setIconPickerOpen(true)}
              aria-label="Choose icon"
              className="block rounded-2xl transition-transform active:scale-95"
            >
              <WishIcon wish={wish} size={wish.photo ? "lg" : "xl"} className={cn(stage === "done" && "opacity-60")} />
            </button>
          }
          name={
            <AutosaveText
              value={wish.name ?? ""}
              emptyLabel="Add a name"
              onSave={(name) => save({ name })}
              ariaLabel="Name"
              appearance="plain"
              className="text-title2 font-semibold tracking-tight text-foreground"
            />
          }
          meta={
            <DetailTypeLabel {...stageLabel(wish)} />
          }
        />

        {stage === "saving" ? (
          <DetailHero
            value={
              wish.holdings.length === 1 ? (
                <AutosaveText
                  value={wish.progress}
                  format={(value) => <AnimatedNumber value={parseFloat(value)} currency={currency} delay={0.15} />}
                  numeric="decimal"
                  parse={(raw) => {
                    const parsed = Number(raw.trim());
                    return raw.trim() === "" || Number.isNaN(parsed) || parsed < 0 ? null : raw.trim();
                  }}
                  onSave={(value) => setTotal(Number(value))}
                  ariaLabel="Set aside so far"
                  appearance="plain"
                />
              ) : wish.holdings.length > 1 ? (
                <button
                  type="button"
                  onClick={holdings.open}
                  aria-label="Edit where it's set aside"
                  className={editableValueClass}
                >
                  <AnimatedNumber value={progress} currency={currency} delay={0.15} />
                </button>
              ) : (
                <AnimatedNumber value={progress} currency={currency} delay={0.15} />
              )
            }
            unit={
              price != null ? (
                <>
                  of <WishPrice wish={wish} />
                </>
              ) : (
                <>
                  set aside · <WishPrice wish={wish} />
                </>
              )
            }
            visual={price != null && <WishProgressBar progress={progress} target={price} segments={wishSegments(wish, accounts)} className="h-2" />}
            caption={caption}
          />
        ) : wish.outcome?.purchase ? (
          <PaidHero wish={wish} />
        ) : (
          <DetailHero
            value={<WishPrice wish={wish} />}
            unit={
              price != null && (
                <>
                  <ApproxPrimary amount={price} currency={currency} rate={wish.primaryRate} />
                  {change != null && Math.abs(change) >= 0.005 && (
                    <span className={cn("ml-2", change < 0 ? "text-(--chart-balance)" : "text-(--expected-spend)")}>
                      {change < 0 ? "↓" : "↑"} {Math.round(Math.abs(change) * 100)}% since {withYear(wish.prices[0].recordedOn)}
                    </span>
                  )}
                </>
              )
            }
            caption={caption}
          />
        )}

        {stage !== "done" && <OpenActions wish={wish} savingShown={savingShown} onStartSaving={() => setSavingShown(true)} />}
        {wish.outcome?.kind === "bought" && <BoughtSection wish={wish} />}

        {(savingShown || wish.contributions.length > 0) && (
          <WishSaving
            wish={wish}
            holdingsRef={holdings.ref}
            editingHoldings={holdings.editing}
            onEditingHoldingsChange={holdings.setEditing}
          />
        )}

        <SettingsSection title="Details">
          {!wish.outcome?.purchase && (
            <SettingsRow label="Currency" description="Changing it converts the price at today's rate.">
              <CurrencyField wish={wish} />
            </SettingsRow>
          )}
          {stage !== "done" && (
            <SettingsRow label="Wait until" description="Hold off buying until then.">
              <DateField
                value={wish.decideAfter ?? ""}
                min={toISO(new Date())}
                placeholder="No wait"
                clearable
                onChange={(decideAfter) => saveWithFeedback(() => save({ decideAfter: decideAfter || undefined }))}
                ariaLabel="Wait until"
                className="w-44"
              />
            </SettingsRow>
          )}
          <SettingsRow label="Link">
            <div className="flex min-w-0 items-center gap-1">
              <AutosaveText
                value={wish.url ?? ""}
                format={(url) => <span className="block max-w-44 truncate">{url.replace(/^https?:\/\/(www\.)?/, "")}</span>}
                parse={(raw) => raw.trim()}
                emptyLabel="Add a link"
                onSave={(url) => save({ url: url || undefined })}
                ariaLabel="Link"
              />
              {wish.url && (
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Open link"
                  render={<a href={wish.url} target="_blank" rel="noopener noreferrer" />}
                >
                  <ExternalLink />
                </Button>
              )}
            </div>
          </SettingsRow>
        </SettingsSection>

        <AutosaveNoteField note={wish.notes} onSave={(notes) => save({ notes: notes || undefined })} placeholder={NOTE_PLACEHOLDER} />

        {wish.prices.length > 1 && <PriceHistory wish={wish} />}
      </div>
      <IconPickerModal
        name={wish.name ?? ""}
        open={iconPickerOpen}
        onClose={() => setIconPickerOpen(false)}
        onSelect={handleIconSelect}
        currentIconKey={wish.iconKey}
        currentCustomIconId={wish.customIconId}
      />
    </div>
  );
}

// Today's price, edited where it's shown like the name. Each change is a
// point in the price history.
function WishPrice({ wish }: { wish: Wish }) {
  const { setWishPrice } = useAppState();
  const price = currentPrice(wish);
  return (
    <AutosaveText
      value={price != null ? String(price) : ""}
      format={(v) => formatPrice(Number(v), wish.currency)}
      numeric="decimal"
      emptyLabel="Add a price"
      parse={(raw) => {
        const parsed = Number(raw.trim());
        return raw.trim() === "" || Number.isNaN(parsed) || parsed <= 0 ? null : raw.trim();
      }}
      onSave={(v) => setWishPrice(wish.id, Number(v))}
      ariaLabel="Price"
      appearance="plain"
      className="tabular-nums"
    />
  );
}

// Restates every price at today's rate; the money set aside stays as it is.
function CurrencyField({ wish }: { wish: Wish }) {
  const { updateWish } = useAppState();
  const options = useCurrencyOptions(wish.currency);
  return (
    <Select
      searchable
      options={options}
      value={wish.currency}
      onChange={(next) =>
        next !== wish.currency && saveWithFeedback(() => updateWish(wish.id, { ...wishFields(wish), currency: next }))
      }
      searchPlaceholder="Search currencies"
      ariaLabel="Currency"
      className="w-44"
    />
  );
}

// What's next for an open wish: buying it, or starting to save for it.
function OpenActions({ wish, savingShown, onStartSaving }: { wish: Wish; savingShown: boolean; onStartSaving: () => void }) {
  const [buying, setBuying] = useState(false);
  if (buying) return <BuyPicker wish={wish} onCancel={() => setBuying(false)} />;

  return (
    <div className="flex gap-2">
      <Button size="action" className="flex-1" onClick={() => setBuying(true)}>
        <ShoppingBag className="size-4" />
        I bought it
      </Button>
      {!savingShown && (
        <Button size="action" variant="outline" className="flex-1" onClick={onStartSaving}>
          <PiggyBank className="size-4" />
          Start saving
        </Button>
      )}
    </div>
  );
}

function PriceHistory({ wish }: { wish: Wish }) {
  return (
    <SettingsSection title="Price history">
      {[...wish.prices].reverse().map((p) => (
        <SettingsRow key={p.recordedOn} label={withYear(p.recordedOn)}>
          <span className="text-footnote tabular-nums text-foreground">{formatPrice(parseFloat(p.amount), wish.currency)}</span>
        </SettingsRow>
      ))}
    </SettingsSection>
  );
}
