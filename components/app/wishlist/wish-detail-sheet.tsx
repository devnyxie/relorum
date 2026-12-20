"use client";

import { useCallback, useState } from "react";
import { CircleStop, ExternalLink, Loader2, PiggyBank, Search, ShoppingBag, Trash2, Undo2, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Select } from "@/components/ui/select";
import { useAppState } from "@/lib/app-state";
import { formatPrice, toISO, withYear } from "@/lib/domain";
import { toIconPatchBody, type IconSelection } from "@/lib/icon-selection";
import { numericInput } from "@/lib/numeric-input";
import { saveWithFeedback } from "@/lib/save";
import { displayName } from "@/lib/transaction-display";
import { useConfirm } from "@/lib/use-confirm";
import { useCurrencyOptions } from "@/lib/use-currency-options";
import { useTransactionSearch } from "@/lib/use-transaction-search";
import { cn } from "@/lib/utils";
import { priceChange } from "@/lib/wish-afford";
import { wishPaceCaption } from "@/lib/wish-pace";
import { currentPrice, PRIORITY_LABEL, stageOf, wishFields, type Wish, type WishFields } from "@/lib/wishes-api";
import { AnimatedNumber } from "../animated-number";
import { ApproxPrimary } from "../approx-primary";
import { AutosaveSelect, AutosaveText } from "../autosave-field";
import { DateField } from "../date-field";
import { DetailHero, DetailIdentity, DetailSection, DetailTypeLabel } from "../detail-layout";
import { DetailSheet } from "../detail-sheet";
import { IconPickerModal } from "../icon-picker-modal";
import { MoneyAddon } from "../money-addon";
import { AutosaveNoteField } from "../note-field";
import { SettingsRow, SettingsSection } from "../settings/settings-list";
import { SheetToolbar, useScrolled } from "../sheet-toolbar";
import { affordSentence, NOTE_PLACEHOLDER, useAffordability } from "./wish-parts";
import { photoAspect, PhotoFill, WishIcon } from "./wish-picture";
import { WishPhotoField } from "./wish-photo-field";
import { wishSegments } from "./wish-holdings";
import { WishProgressBar } from "./wish-progress-bar";
import { useHoldingsEditor, useSetTotal, WishSaving } from "./wish-saving";

// Mounted once with the other overlays and toggled; pass a retained wish so
// its content survives the exit transition.
export function WishDetailSheet({ open, wish, onClose }: { open: boolean; wish: Wish | null; onClose: () => void }) {
  return (
    <DetailSheet open={open && wish !== null} onOpenChange={(o) => !o && onClose()} title={wish?.name ?? "Wish"}>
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
  const { updateWish, dropWish, reopenWish, stopSaving, deleteWish, money, accounts } = useAppState();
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

  const save = (overrides: Partial<WishFields>) => updateWish(wish.id, { ...wishFields(wish), ...overrides });

  async function handleDelete() {
    const ok = await confirm({
      title: `Delete ${wish.name}?`,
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
      title: `Let go of ${wish.name}?`,
      description: `You've decided you don't want it: it moves to Done, counted as money kept${progress > 0 ? `, and the ${formatPrice(progress, currency)} set aside becomes free again` : ""}. You can put it back on the wishlist any time.`,
      confirmLabel: "Let it go",
    });
    if (ok) dropWish(wish.id);
  }

  async function handleStopSaving() {
    const ok = await confirm({
      title: `Stop saving for ${wish.name}?`,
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
      <div className="mx-auto flex w-full max-w-xl flex-col gap-7 px-5 pb-8 pt-2 md:px-8">
        {wish.photo && <PhotoSection wish={wish} active={open} />}
        <DetailIdentity
          icon={
            <button
              type="button"
              onClick={() => setIconPickerOpen(true)}
              aria-label="Choose icon"
              className="block rounded-xl transition-transform active:scale-95"
            >
              <WishIcon wish={wish} size="lg" className={cn(stage === "done" && "opacity-60")} />
            </button>
          }
          name={
            <AutosaveText
              value={wish.name}
              onSave={(name) => save({ name })}
              ariaLabel="Name"
              className="truncate text-title2 font-semibold tracking-tight text-foreground"
              appearance="plain"
            />
          }
          meta={
            <>
              <DetailTypeLabel {...stageLabel(wish)} />
              {wish.priority !== "normal" && <Badge variant="secondary">{PRIORITY_LABEL[wish.priority]} priority</Badge>}
            </>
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
                <button type="button" onClick={holdings.open} aria-label="Edit where it's set aside" className="text-left">
                  <AnimatedNumber value={progress} currency={currency} delay={0.15} />
                </button>
              ) : (
                <AnimatedNumber value={progress} currency={currency} delay={0.15} />
              )
            }
            unit={price != null ? `of ${formatPrice(price, currency)}` : "set aside"}
            visual={price != null && <WishProgressBar progress={progress} target={price} segments={wishSegments(wish, accounts)} className="h-2" />}
            caption={caption}
          />
        ) : (
          <DetailHero
            value={price != null ? formatPrice(price, currency) : <span className="text-muted-foreground">No price</span>}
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
        {wish.outcome?.kind === "bought" && <BoughtSection wish={wish} onClose={onClose} />}

        {(savingShown || wish.contributions.length > 0) && (
          <WishSaving
            wish={wish}
            holdingsRef={holdings.ref}
            editingHoldings={holdings.editing}
            onEditingHoldingsChange={holdings.setEditing}
          />
        )}

        <SettingsSection title="Details">
          <SettingsRow label="Price">
            <PriceField wish={wish} />
          </SettingsRow>
          <SettingsRow label="Priority">
            <AutosaveSelect
              value={wish.priority}
              options={(["high", "normal", "low"] as const).map((p) => ({ value: p, label: PRIORITY_LABEL[p] }))}
              onSave={(priority) => save({ priority: priority as Wish["priority"] })}
              ariaLabel="Priority"
              className="w-44"
            />
          </SettingsRow>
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

        {!wish.photo && <PhotoSection wish={wish} active={open} />}

        <AutosaveNoteField note={wish.notes} onSave={(notes) => save({ notes: notes || undefined })} placeholder={NOTE_PLACEHOLDER} />

        {wish.prices.length > 1 && <PriceHistory wish={wish} />}
      </div>
      <IconPickerModal
        name={wish.name}
        open={iconPickerOpen}
        onClose={() => setIconPickerOpen(false)}
        onSelect={handleIconSelect}
        currentIconKey={wish.iconKey}
        currentCustomIconId={wish.customIconId}
      />
    </div>
  );
}

// Leads the sheet once there is one; until then a quiet spot to add it.
function PhotoSection({ wish, active }: { wish: Wish; active: boolean }) {
  const { setWishPhoto, removeWishPhoto } = useAppState();
  const [busy, setBusy] = useState(false);
  const run = useCallback(async (work: () => Promise<unknown>) => {
    setBusy(true);
    await saveWithFeedback(work);
    setBusy(false);
  }, []);
  const pick = useCallback((file: File) => run(() => setWishPhoto(wish.id, file)), [run, setWishPhoto, wish.id]);

  return (
    <WishPhotoField
      active={active}
      busy={busy}
      onPick={pick}
      onRemove={() => run(() => removeWishPhoto(wish.id))}
      preview={
        wish.photo && (
          <div className="max-h-[60vh]" style={{ aspectRatio: photoAspect(wish.photo) }}>
            <PhotoFill wish={wish} photo={wish.photo} size="full" className="size-full" />
          </div>
        )
      }
    />
  );
}

// Today's price; changing the currency restates every price at today's
// rate, the money set aside stays as it is.
function PriceField({ wish }: { wish: Wish }) {
  const { setWishPrice, updateWish } = useAppState();
  const price = currentPrice(wish);
  const [amount, setAmount] = useState(price != null ? String(price) : "");
  const options = useCurrencyOptions(wish.currency);
  const parsed = parseFloat(amount);
  const valid = !Number.isNaN(parsed) && parsed > 0;

  function commit() {
    if (!valid || parsed === price) return;
    saveWithFeedback(() => setWishPrice(wish.id, parsed));
  }

  return (
    <div className="flex items-center gap-2">
      <InputGroup className="w-32">
        <MoneyAddon currency={wish.currency} />
        <InputGroupInput
          aria-label="Price"
          value={amount}
          {...numericInput("decimal", setAmount)}
          onBlur={commit}
          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
          placeholder="0"
        />
      </InputGroup>
      <Select
        searchable
        options={options}
        value={wish.currency}
        onChange={(next) =>
          next !== wish.currency && saveWithFeedback(() => updateWish(wish.id, { ...wishFields(wish), currency: next }))
        }
        searchPlaceholder="Search currencies"
        ariaLabel="Currency"
        className="w-24"
      />
    </div>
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

// Which payment it was, so the purchase is on record and can start an
// item's history. Optional: a cash buy or a payment not synced yet.
function BuyPicker({ wish, onCancel }: { wish: Wish; onCancel: () => void }) {
  const { buyWish, bankConnections, accounts } = useAppState();
  const hasTransactions = bankConnections.length > 0 || accounts.some((a) => a.kind === "manual");
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const results = useTransactionSearch(query, hasTransactions, 12);
  const payments = results?.filter((tx) => tx.credit_debit === "DBIT").slice(0, 6);

  async function buy(transactionId?: string) {
    setBusy(true);
    const updated = await buyWish(wish.id, transactionId);
    setBusy(false);
    if (updated) onCancel();
  }

  return (
    <DetailSection
      title="Which payment was it?"
      trailing={
        <button type="button" onClick={onCancel} className="text-accent">
          Cancel
        </button>
      }
    >
      {hasTransactions && (
        <>
          <InputGroup className="h-11 rounded-xl">
            <InputGroupAddon>
              <Search />
            </InputGroupAddon>
            <InputGroupInput value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search payments" aria-label="Search payments" autoFocus />
          </InputGroup>
          <ul className="flex flex-col">
            {payments === undefined ? (
              <li className="flex items-center gap-2 py-3 text-footnote text-muted-foreground">
                <Loader2 className="size-3.5 animate-spin" /> Looking…
              </li>
            ) : payments.length === 0 ? (
              <li className="py-3 text-footnote text-muted-foreground">No payments match.</li>
            ) : (
              payments.map((tx) => (
                <li key={tx.id}>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => buy(tx.id)}
                    className="flex w-full items-center justify-between gap-3 rounded-lg px-2 py-2.5 text-left text-footnote transition-colors hover:bg-muted/50 active:bg-muted/60"
                  >
                    <span className="flex min-w-0 flex-col">
                      <span className="truncate text-foreground">{displayName(tx) || "—"}</span>
                      <span className="text-caption text-muted-foreground">{tx.booking_date && withYear(tx.booking_date)}</span>
                    </span>
                    <span className="shrink-0 tabular-nums text-foreground">{formatPrice(parseFloat(tx.amount), tx.currency)}</span>
                  </button>
                </li>
              ))
            )}
          </ul>
        </>
      )}
      {parseFloat(wish.progress) > 0 && (
        <p className="text-caption text-muted-foreground">What you set aside for it stops being held back once it&apos;s bought.</p>
      )}
      <Button variant="outline" size="action" disabled={busy} onClick={() => buy()}>
        {busy && <Loader2 className="size-4 animate-spin" />}
        {hasTransactions ? "It's not here, just mark it bought" : "Mark it bought"}
      </Button>
    </DetailSection>
  );
}

const LIFESPANS = [1, 2, 3, 5, 7, 10];

// The purchase, and tracking the thing from here on as a durable item.
function BoughtSection({ wish, onClose }: { wish: Wish; onClose: () => void }) {
  const { trackWish, openItem } = useAppState();
  const [years, setYears] = useState("3");
  const [busy, setBusy] = useState(false);
  const { purchase, itemId, decidedOn } = wish.outcome!;

  async function track() {
    setBusy(true);
    await trackWish(wish.id, Math.round(Number(years) * 365));
    setBusy(false);
  }

  return (
    <SettingsSection title="Bought">
      <SettingsRow label={purchase ? purchase.name : "On"} description={purchase ? withYear(purchase.date) : undefined}>
        <span className="text-footnote tabular-nums text-foreground">
          {purchase ? formatPrice(parseFloat(purchase.amount), purchase.currency) : withYear(decidedOn)}
        </span>
      </SettingsRow>
      {itemId ? (
        <SettingsRow label="Tracked as an item">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              onClose();
              openItem(itemId);
            }}
          >
            Open
          </Button>
        </SettingsRow>
      ) : (
        <SettingsRow label="Track it" description="See when it's due for replacing, with everything else you track.">
          <div className="flex items-center gap-2">
            <Select
              value={years}
              options={LIFESPANS.map((y) => ({ value: String(y), label: y === 1 ? "Lasts a year" : `Lasts ${y} years` }))}
              onChange={setYears}
              ariaLabel="How long it lasts"
              className="w-36"
            />
            <Button size="field" disabled={busy} onClick={track}>
              {busy && <Loader2 className="size-3.5 animate-spin" />}
              Track
            </Button>
          </div>
        </SettingsRow>
      )}
    </SettingsSection>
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
