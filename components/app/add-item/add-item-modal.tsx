"use client";

import { Select } from "@/components/ui/select";
import { useCurrencyOptions } from "@/lib/use-currency-options";
import { useEffect, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion, type Variants } from "motion/react";
import { toast } from "sonner";
import { ChevronRight, Gift, Landmark, Search, X } from "lucide-react";
import { formatPrice, type ItemType } from "@/lib/domain";
import { useAppState } from "@/lib/app-state";
import { usePrimaryCurrency } from "@/lib/auth-context";
import { type BankPick, accountScope, canWiden, followerOfCharges, pickFacts } from "@/lib/bank-picks";
import { useSeveralAccounts } from "@/lib/use-several-accounts";
import { getBankBillPick, type CreateItemDraft } from "@/lib/items-api";
import {
  KIND_COPY,
  KIND_ORDER,
  type ItemDraft,
  isDraftComplete,
  kindTint,
  newItemDraft,
  newItemMonthlyCost,
  repick,
  rescope,
  toCreateDraft,
  withInterval,
  withKind,
} from "@/lib/item-kinds";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogClose, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { InputGroup, InputGroupInput } from "@/components/ui/input-group";
import { MoneyAddon } from "../money-addon";
import { PayeeList, PayeeSearch, PayeesPlaceholder, suggestedPayees } from "./bank-payees";
import { PaymentPicker } from "./payment-picker";
import { KindGlyph } from "./kind-glyph";
import { KindReadout } from "./kind-readout";
import { MonthStrip } from "./month-strip";
import { MonthlyImpact } from "./monthly-impact";
import { PriceHistory } from "./price-history";
import { numericInput } from "@/lib/numeric-input";
import { useInstanceStatus } from "@/lib/instance-api";

// The form is a step forward from picking a kind: it slides in from the
// right, and Change slides back. Reduced motion keeps only the fade.
const step = { type: "spring", bounce: 0, duration: 0.3 } as const;
const stepVariants: Variants = {
  enter: (direction: number) => ({ x: direction * 24, opacity: 0 }),
  center: { x: 0, opacity: 1 },
  exit: (direction: number) => ({ x: -direction * 24, opacity: 0 }),
};
const reveal = { type: "spring", bounce: 0, duration: 0.4 } as const;
const sectionTitle = "text-caption2 font-medium uppercase tracking-widest text-faint";

// What the item will follow, in a line under the form.
function pickSummary(pick: BankPick, kind: ItemType, scope: string | null): { title: string; detail: string } {
  const name = scope ? `${pick.payee.name} · ${scope}` : pick.payee.name;
  if (pick.kind === "shop") return { title: `Every charge from ${name}`, detail: "Now and later. Its monthly cost is what you really spend." };
  if ((pick.kind === "bill" || pick.kind === "payment") && (pick.kind === "bill" ? pick.bill : pick.payment).checksEach)
    return { title: `Follows ${name}`, detail: "Its price varies, so you confirm new charges. After three yeses they join on their own." };
  if (pick.kind === "bill") return { title: `Follows the ${name} bill`, detail: "Price, dates and history update themselves from your bank." };
  // Something that renews follows its payee at this price from the first
  // charge on (items/charges.go CreateFromBank).
  const taker = pick.kind === "charges" && KIND_COPY[kind].shape === "cadence" ? followerOfCharges(pick.payee, pick.charges.map((c) => c.amount)) : null;
  if (taker) return { title: `${pick.kind === "charges" && pick.charges.length > 1 ? "Charges" : "One charge"} from ${name}`, detail: `New ones won't join: ${taker.name} already follows this price.` };
  if (pick.kind === "payment" || KIND_COPY[kind].shape === "cadence") {
    const amount = pick.kind === "payment" ? pick.payment.amount : pick.charges[0].amount;
    return { title: `Follows ${name} at about ${formatPrice(amount, pick.payee.currency)}`, detail: "New charges at this price join on their own." };
  }
  const n = pick.charges.length;
  return {
    title: n === 1 ? `One charge from ${name}` : `${n} charges from ${name}`,
    detail: "Add more charges, from anywhere, on the item's page.",
  };
}

// Adding an item. With a bank connected, the payees it found come first: a
// bill, a whole shop, or specific receipts fill in name, price, kind and
// dates in one tap; otherwise (or for anything the bank doesn't know) you
// pick what kind of thing it is and the form speaks that kind's language.
// Tags are never asked for here; they belong to the item page.
export function AddItemModal({
  open,
  onClose,
  onSave,
  initialSeriesId,
}: {
  open: boolean;
  onClose: () => void;
  onSave: (draft: CreateItemDraft) => void;
  // Opens straight on this bill (Settings' "Track as item").
  initialSeriesId?: string | null;
}) {
  const { items, bankState, accounts, bankPayees: payees, refreshBankPayees, openAddWish } = useAppState();
  const instance = useInstanceStatus();
  const currency = usePrimaryCurrency();
  const severalAccounts = useSeveralAccounts();
  const [stage, setStage] = useState<"pick" | "form">("pick");
  const [draft, setDraft] = useState<ItemDraft>(() => newItemDraft("subscription"));
  const [pick, setPick] = useState<BankPick | null>(null);
  // The payment "Track all" widened from, to go back to.
  const [narrow, setNarrow] = useState<BankPick | null>(null);
  // A manual item's own currency; starts on the primary one.
  const [manualCurrency, setManualCurrency] = useState(currency);
  const currencyOptions = useCurrencyOptions(manualCurrency, { byCode: true });
  const [searching, setSearching] = useState(false);
  const [presetLoading, setPresetLoading] = useState(false);

  const patch = (next: Partial<ItemDraft>) => setDraft((d) => ({ ...d, ...next }));

  useEffect(() => {
    if (!open) return;
    setStage("pick");
    setManualCurrency(currency);
    setDraft(newItemDraft("subscription"));
    setPick(null);
    setNarrow(null);
    setSearching(false);
    setPresetLoading(!!initialSeriesId);
    let cancelled = false;
    // Already in hand; this only catches up in the background.
    refreshBankPayees();
    if (initialSeriesId) {
      getBankBillPick(initialSeriesId)
        .then(({ payee, bill }) => !cancelled && choose({ kind: "bill", payee, bill }))
        .catch((err) => {
          if (cancelled) return;
          toast.error("Can't track this payment", { description: err instanceof Error ? err.message.charAt(0).toUpperCase() + err.message.slice(1) : undefined });
          onClose();
        })
        .finally(() => !cancelled && setPresetLoading(false));
    }
    return () => {
      cancelled = true;
    };
  }, [open, initialSeriesId, refreshBankPayees]);

  const choose = (next: BankPick, kind?: ItemType) => {
    setDraft((d) => repick(d, pickFacts(next), kind));
    setPick(next);
    setNarrow(null);
    setSearching(false);
    setStage("form");
  };

  const follow = (next: BankPick, from: BankPick | null) => {
    setDraft((d) => rescope(d, pickFacts(next)));
    setPick(next);
    setNarrow(from);
  };

  const pickKind = (kind: ItemType) => {
    if (pick) choose(pick, kind);
    else {
      setDraft((d) => withKind(d, kind));
      setStage("form");
    }
  };

  const facts = pick ? pickFacts(pick) : null;
  // A pick is priced in its account's currency; a manual item in the one picked.
  const itemCurrency = pick?.payee.currency ?? manualCurrency;
  const summary = pick ? pickSummary(pick, draft.kind, accountScope(pick.payee.account, severalAccounts)) : null;
  const canSave = isDraftComplete(draft) || (facts !== null && draft.name.trim() !== "");
  const save = () => canSave && onSave(toCreateDraft(draft, facts, manualCurrency));

  const hasPayees = (payees?.length ?? 0) > 0;
  // Only somewhere with transactions can have payees: elsewhere there's
  // nothing to wait for, so no placeholder.
  const payeesPossible = bankState !== "none" || accounts.some((a) => a.kind === "manual");
  const selectedKey = facts?.key ?? null;
  const suggestions = payees ? suggestedPayees(payees) : [];
  if (pick && !suggestions.some((p) => p.key === pick.payee.key)) suggestions.unshift(pick.payee);
  // One bill or receipt from a shop: the impact line names the whole shop.
  const shop = pick && pick.kind !== "shop" && pick.payee.kind === "shop" ? { name: pick.payee.name, monthlySpend: pick.payee.monthlySpend } : null;
  // How long things last is measured for a bill or a whole shop; picked
  // charges, or a payment too new to have a rhythm, leave it to you.
  const measuredRange = pick?.kind === "bill" || pick?.kind === "shop" || (pick?.kind === "payment" && pick.payment.avgIntervalDays !== null);
  // Something that renews starts from one payment; a shop or a receipt is
  // for things that run out or wear out.
  const startsFromPayment = KIND_COPY[draft.kind].shape === "cadence";

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent size="xl" anchor="top" className="max-w-2xl overflow-hidden bg-surface">
        <DialogHeader>
          <DialogTitle>{stage === "form" ? "New item" : "What are you adding?"}</DialogTitle>
          <DialogClose>
            <X className="size-4" />
          </DialogClose>
        </DialogHeader>

        <AnimatePresence mode="popLayout" initial={false} custom={stage === "form" ? 1 : -1}>
          <motion.div
            key={stage}
            custom={stage === "form" ? 1 : -1}
            variants={stepVariants}
            initial="enter"
            animate="center"
            exit="exit"
            transition={step}
            className="flex min-h-0 flex-col max-md:flex-1"
          >
          {stage === "pick" ? (
            <DialogBody className="gap-6">
              {(payees === null && payeesPossible) || presetLoading ? (
                <PayeesPlaceholder />
              ) : (
                hasPayees && (
                  <section className="flex flex-col gap-2">
                    <h3 className={sectionTitle}>Found in your bank</h3>
                    {pick && (
                      <p className="text-footnote text-muted-foreground">
                        Picked <span className="text-foreground">{pick.payee.name}</span>. Pick something else, or a kind below to keep it.
                      </p>
                    )}
                    {searching || suggestions.length === 0 ? (
                      <PayeeSearch payees={payees!} selectedKey={selectedKey} onPick={(p) => choose(p)} />
                    ) : (
                      <>
                        <PayeeList payees={suggestions} selectedKey={selectedKey} onPick={(p) => choose(p)} />
                        <button
                          type="button"
                          onClick={() => setSearching(true)}
                          className="flex items-center gap-2 self-start rounded-md px-1 py-1 text-footnote text-accent outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <Search className="size-3.5" aria-hidden />
                          Search all {payees!.length} payments
                        </button>
                      </>
                    )}
                  </section>
                )
              )}

              <section className="flex flex-col gap-2">
                <h3 className={sectionTitle}>{hasPayees && !pick ? "Or describe it yourself" : "What kind of thing is it?"}</h3>
                <div className="grid grid-cols-2 gap-3">
                  {KIND_ORDER.map((kind) => (
                    <motion.button
                      key={kind}
                      type="button"
                      whileTap={{ scale: 0.98 }}
                      onClick={() => pickKind(kind)}
                      className={cn(
                        "flex flex-col items-stretch justify-between gap-3 rounded-xl p-4 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                        hasPayees ? "h-32" : "h-36",
                      )}
                      style={{ backgroundColor: kindTint(kind, 10), boxShadow: `inset 0 0 0 1px ${kindTint(kind, 24)}` }}
                    >
                      <KindGlyph kind={kind} />
                      <span className="flex flex-col gap-0.5">
                        <span className="text-callout font-medium text-foreground">{KIND_COPY[kind].title}</span>
                        <span className="text-caption text-muted-foreground">{KIND_COPY[kind].example}</span>
                      </span>
                    </motion.button>
                  ))}
                </div>
                {!pick && <WishTile onClick={() => { onClose(); openAddWish(); }} />}
              </section>
              {bankState === "none" && instance?.features.bank && (
                <p className="text-footnote text-muted-foreground">
                  <Link href="/settings/bank" onClick={onClose} className="text-accent hover:underline">
                    Connect a bank
                  </Link>{" "}
                  to add bills and subscriptions straight from your statements.
                </p>
              )}
            </DialogBody>
          ) : (
            <div className="flex min-h-0 flex-col gap-5">
              <div
                className="flex items-center gap-3 rounded-xl p-3"
                style={{ backgroundColor: kindTint(draft.kind, 10), boxShadow: `inset 0 0 0 1px ${kindTint(draft.kind, 24)}` }}
              >
                <KindGlyph kind={draft.kind} />
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="text-callout font-medium text-foreground">{KIND_COPY[draft.kind].title}</span>
                  <span className="truncate text-caption text-muted-foreground">{KIND_COPY[draft.kind].example}</span>
                </div>
                <Button variant="ghost" size="sm" onClick={() => setStage("pick")}>
                  Change
                </Button>
              </div>

              <DialogBody className="gap-5">
                <div className="flex items-start gap-4">
                  <Input
                    aria-label="Name"
                    placeholder="Name it"
                    autoFocus={!pick}
                    value={draft.name}
                    onChange={(e) => patch({ name: e.target.value, named: true })}
                    onKeyDown={(e) => e.key === "Enter" && save()}
                    className="h-auto min-w-0 flex-1 rounded-none border-0 bg-transparent px-0 py-1 text-display font-semibold tracking-tight focus-visible:ring-0 md:text-display dark:bg-transparent"
                    data-large-field
                  />
                  {!pick && (
                    <Select searchable
                      options={currencyOptions}
                      value={manualCurrency}
                      onChange={setManualCurrency}
                      searchPlaceholder="Search currencies"
                      className="h-8 w-24 shrink-0 pointer-coarse:h-11"
                    />
                  )}
                  {!pick && (
                    <InputGroup className="w-36 shrink-0">
                      <MoneyAddon currency={manualCurrency} />
                      <InputGroupInput
                        aria-label="Price"
                        placeholder="0.00"
                        value={draft.amount}
                        {...numericInput("decimal", (v) => patch({ amount: v }))}
                      />
                    </InputGroup>
                  )}
                </div>

                <KindReadout
                  draft={draft}
                  currency={itemCurrency}
                  onChange={patch}
                  onInterval={(days) => setDraft((d) => withInterval(d, days, facts))}
                  lastCharged={facts?.lastSeen ?? null}
                  measuredRange={measuredRange}
                />

                <div className="flex flex-col gap-3">
                  {facts ? (
                    <PriceHistory history={{ charges: facts.chart, currency: itemCurrency, avgIntervalDays: facts.intervalDays }} kind={draft.kind} nextDate={startsFromPayment ? draft.date : undefined} />
                  ) : (
                    <MonthStrip draft={draft} items={items} onChange={patch} />
                  )}
                  <MonthlyImpact
                    monthly={newItemMonthlyCost(draft, facts)}
                    currency={itemCurrency}
                    primaryRate={pick ? pick.payee.primaryRate : manualCurrency === currency ? 1 : null}
                    items={items}
                    primaryCurrency={currency}
                    shop={shop}
                  />
                </div>

                {pick ? (
                  <motion.div
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={reveal}
                    className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl bg-card p-3 ring-1 ring-foreground/10"
                  >
                    <Landmark className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                    <span className="flex min-w-48 flex-1 flex-col">
                      <span className="text-footnote text-foreground">{summary!.title}</span>
                      <span className="text-caption text-muted-foreground">{summary!.detail}</span>
                    </span>
                    <span className="ml-auto flex items-center">
                      {startsFromPayment && canWiden(pick) && (
                        <Button variant="ghost" size="sm" className="text-accent" onClick={() => follow({ kind: "shop", payee: pick.payee }, pick)}>
                          Track all
                        </Button>
                      )}
                      {narrow && (
                        <Button variant="ghost" size="sm" className="text-accent" onClick={() => follow(narrow, null)}>
                          Only this price
                        </Button>
                      )}
                      <Button variant="ghost" size="sm" onClick={() => { setPick(null); setNarrow(null); }}>
                        Unlink
                      </Button>
                    </span>
                  </motion.div>
                ) : (
                  hasPayees &&
                  (searching ? (
                    <motion.div initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} transition={reveal} className="flex flex-col gap-2">
                      {startsFromPayment ? (
                        <PaymentPicker payees={payees!} selectedKey={null} onPick={(p) => choose(p, draft.kind)} />
                      ) : (
                        <PayeeSearch payees={payees!} selectedKey={null} onPick={(p) => choose(p, draft.kind)} />
                      )}
                      <Button variant="ghost" size="sm" className="self-start text-muted-foreground" onClick={() => setSearching(false)}>
                        Keep it manual
                      </Button>
                    </motion.div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setSearching(true)}
                      className="flex items-center gap-3 rounded-xl border border-dashed border-border px-3 py-3 text-left outline-none transition-colors hover:border-accent/60 hover:bg-card/50 focus-visible:ring-2 focus-visible:ring-ring/50"
                    >
                      <Landmark className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="text-footnote text-foreground">Start it from your bank</span>
                        <span className="text-caption text-muted-foreground">{startsFromPayment ? "Pick it from your latest payments." : "A shop, or one receipt."}</span>
                      </span>
                      <ChevronRight className="size-4 shrink-0 text-faint" aria-hidden />
                    </button>
                  ))
                )}
              </DialogBody>

              <Button
                size="lg"
                className="bg-accent text-accent-foreground pointer-fine:self-end hover:bg-accent/90 active:scale-[0.98]"
                disabled={!canSave}
                onClick={save}
              >
                Add item
              </Button>
            </div>
          )}
          </motion.div>
        </AnimatePresence>
      </DialogContent>
    </Dialog>
  );
}

// Not something you pay for yet: it goes on the wishlist instead.
function WishTile({ onClick }: { onClick: () => void }) {
  const tint = (percent: number) => `color-mix(in oklab, var(--accent) ${percent}%, transparent)`;
  return (
    <motion.button
      type="button"
      whileTap={{ scale: 0.98 }}
      onClick={onClick}
      className="flex items-center gap-3 rounded-xl p-4 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      style={{ backgroundColor: tint(6), boxShadow: `inset 0 0 0 1px ${tint(18)}` }}
    >
      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg text-accent" style={{ backgroundColor: tint(14) }}>
        <Gift className="size-4.5" aria-hidden />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-callout font-medium text-foreground">Something you want</span>
        <span className="text-caption text-muted-foreground">Not bought yet. It goes on your wishlist</span>
      </span>
      <ChevronRight className="size-4 shrink-0 text-faint" aria-hidden />
    </motion.button>
  );
}
