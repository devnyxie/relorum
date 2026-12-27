"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Dialog } from "@base-ui/react/dialog";
import { Gift, Plus, Search } from "lucide-react";
import { dueChip, formatPrice, upcoming, type Item } from "@/lib/domain";
import { useAppState } from "@/lib/app-state";
import { useAuth } from "@/lib/auth-context";
import type { ExpenseTransaction } from "@/lib/bank-api";
import { categoryColor, EDITABLE_CATEGORIES } from "@/lib/expense-categories";
import { wishName } from "@/lib/wishes-api";
import { WishIcon } from "./wishlist/wish-picture";
import { DESTINATIONS } from "@/lib/nav-items";
import { settingsHref, settingsSectionsFor } from "@/lib/settings-sections";
import { displayName } from "@/lib/transaction-display";
import { useTransactionSearch } from "@/lib/use-transaction-search";
import { cn, normalizeForSearch } from "@/lib/utils";
import { Command, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { dayLabel } from "./balance-over-time";
import { ItemIcon } from "./item-icon";

/** Owns the open/closed state and the global ⌘K / Ctrl+K listener. */
export function useCommandPalette() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((v) => !v);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return { open, setOpen };
}

const matches = (q: string, ...texts: (string | null | undefined)[]) =>
  texts.some((t) => t && normalizeForSearch(t).includes(q));

// One result: a leading mark, a title with an optional line under it, and
// something short at the end (a date, an amount).
function Row({ lead, title, detail, trail }: { lead: ReactNode; title: string; detail?: string | null; trail?: ReactNode }) {
  return (
    <>
      <span className="flex size-6 shrink-0 items-center justify-center">{lead}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate">{title}</span>
        {detail && <span className="block truncate text-caption text-muted-foreground">{detail}</span>}
      </span>
      {trail && <span className="shrink-0 text-caption tabular-nums text-muted-foreground">{trail}</span>}
    </>
  );
}

function Dot({ color }: { color: string }) {
  return <span className="size-2 rounded-full" style={{ backgroundColor: color }} />;
}

function TransactionRow({ tx }: { tx: ExpenseTransaction }) {
  const debit = tx.credit_debit === "DBIT";
  return (
    <Row
      lead={<Dot color={tx.category ? categoryColor(tx.category) : "var(--muted-foreground)"} />}
      title={displayName(tx) || "—"}
      detail={tx.note ?? [tx.category, tx.booking_date && dayLabel(tx.booking_date)].filter(Boolean).join(" · ")}
      trail={
        <span className={cn(!debit && "text-type-consumable")}>
          {debit ? "−" : "+"}
          {formatPrice(parseFloat(tx.amount), tx.currency)}
        </span>
      }
    />
  );
}

export function CommandPalette({
  items,
  open,
  onOpenChange,
  onSelectItem,
  onAdd,
}: {
  items: Item[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelectItem: (id: string) => void;
  onAdd: () => void;
}) {
  const router = useRouter();
  const { user } = useAuth();
  const { wishes, openWish, openAddWish, bankConnections, accounts } = useAppState();
  const [query, setQuery] = useState("");
  // Each opening starts empty.
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (!open) setQuery("");
  }

  const q = normalizeForSearch(query.trim());
  const hasTransactions = bankConnections.length > 0 || accounts.some((a) => a.kind === "manual");
  const transactions = useTransactionSearch(query, open && hasTransactions);

  const results = useMemo(() => {
    const actions = [
      { id: "add-item", label: "Add to Tracked", icon: Plus, run: onAdd },
      { id: "new-wish", label: "Add a wish", icon: Gift, run: openAddWish },
    ];
    const pages = [
      ...DESTINATIONS.map((d) => ({ href: d.href, label: d.label, detail: null as string | null, icon: d.icon })),
      ...settingsSectionsFor(user?.role).map((s) => ({
        href: settingsHref(s.slug),
        label: s.label,
        detail: s.description,
        icon: s.icon,
      })),
    ];
    if (!q) {
      return {
        due: upcoming(items, 4),
        items: [],
        wishes: [],
        categories: [],
        actions,
        pages: pages.slice(0, DESTINATIONS.length),
      };
    }
    return {
      due: [],
      items: items.filter((i) => matches(q, i.name, ...i.tags.map((t) => t.name))).slice(0, 5),
      wishes: wishes.filter((w) => !w.outcome && matches(q, wishName(w))).slice(0, 4),
      categories: EDITABLE_CATEGORIES.filter((c) => matches(q, c)).slice(0, 3),
      actions: actions.filter((a) => matches(q, a.label)),
      pages: pages.filter((p) => matches(q, p.label, p.detail)),
    };
  }, [q, items, wishes, user?.role, onAdd, openAddWish]);

  function run(action: () => void) {
    onOpenChange(false);
    action();
  }
  const go = (href: string) => run(() => router.push(href));
  const searchExpenses = () => go(`/expenses?q=${encodeURIComponent(query.trim())}`);

  const shownTransactions = transactions ?? [];
  const nothing =
    q &&
    transactions !== null &&
    shownTransactions.length === 0 &&
    results.items.length + results.wishes.length + results.categories.length + results.actions.length + results.pages.length === 0;

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      {/* pointer-events-auto on both: overrides the "none" Vaul's drawer
          sets on body while open, so the palette works over an open sheet. */}
      <Dialog.Portal>
        <Dialog.Backdrop className="scrim pointer-events-auto fixed inset-0 z-(--z-overlay-content) duration-150" />
        <Dialog.Popup className="pointer-events-auto fixed left-1/2 top-[14dvh] z-(--z-overlay-content) w-[calc(100%-2rem)] max-w-xl -translate-x-1/2 rounded-xl border border-border bg-popover shadow-[var(--shadow-elevated)] transition-[opacity,scale] duration-150 data-[starting-style]:scale-95 data-[starting-style]:opacity-0 data-[ending-style]:scale-95 data-[ending-style]:opacity-0">
          <Dialog.Title className="sr-only">Search</Dialog.Title>
          {/* Matching is ours (diacritic-insensitive; transactions on the
              server); cmdk only supplies the keyboard model. */}
          <Command shouldFilter={false} loop>
            <CommandInput
              autoFocus
              value={query}
              onValueChange={setQuery}
              placeholder="Search items, transactions, notes, wishes…"
            />
            <CommandList className="max-h-[min(28rem,60dvh)] p-1">
              {results.due.length > 0 && (
                <CommandGroup heading="Due soon">
                  {results.due.map((item) => (
                    <CommandItem key={item.id} value={`due-${item.id}`} onSelect={() => run(() => onSelectItem(item.id))}>
                      <Row
                        lead={<ItemIcon item={item} size="sm" />}
                        title={item.name}
                        trail={
                          <>
                            {item.price != null && `${formatPrice(item.price, item.currency)} · `}
                            {dueChip(item).label}
                          </>
                        }
                      />
                    </CommandItem>
                  ))}
                </CommandGroup>
              )}

              {results.items.length > 0 && (
                <CommandGroup heading="Items">
                  {results.items.map((item) => (
                    <CommandItem key={item.id} value={`item-${item.id}`} onSelect={() => run(() => onSelectItem(item.id))}>
                      <Row
                        lead={<ItemIcon item={item} size="sm" />}
                        title={item.name}
                        detail={item.tags.map((t) => t.name).join(", ") || null}
                        trail={dueChip(item).label}
                      />
                    </CommandItem>
                  ))}
                </CommandGroup>
              )}

              {hasTransactions && (q ? shownTransactions.length > 0 : transactions !== null) && (
                <CommandGroup heading={q ? "Transactions" : "Recent transactions"}>
                  {shownTransactions.map((tx) => (
                    <CommandItem
                      key={tx.id}
                      value={`tx-${tx.id}`}
                      onSelect={q ? searchExpenses : () => go("/expenses")}
                    >
                      <TransactionRow tx={tx} />
                    </CommandItem>
                  ))}
                  {q && (
                    <CommandItem value="tx-all" onSelect={searchExpenses}>
                      <Row lead={<Search className="size-4" />} title={`All transactions matching “${query.trim()}”`} />
                    </CommandItem>
                  )}
                </CommandGroup>
              )}

              {results.categories.length > 0 && (
                <CommandGroup heading="Spending by category">
                  {results.categories.map((c) => (
                    <CommandItem key={c} value={`cat-${c}`} onSelect={() => go(`/expenses?category=${encodeURIComponent(c)}`)}>
                      <Row lead={<Dot color={categoryColor(c)} />} title={c} />
                    </CommandItem>
                  ))}
                </CommandGroup>
              )}

              {results.wishes.length > 0 && (
                <CommandGroup heading="Wishlist">
                  {results.wishes.map((w) => (
                    <CommandItem key={w.id} value={`wish-${w.id}`} onSelect={() => run(() => openWish(w.id))}>
                      <Row lead={<WishIcon wish={w} size="sm" />} title={wishName(w)} />
                    </CommandItem>
                  ))}
                </CommandGroup>
              )}

              {results.actions.length > 0 && (
                <CommandGroup heading="Actions">
                  {results.actions.map((a) => (
                    <CommandItem key={a.id} value={a.id} onSelect={() => run(a.run)}>
                      <Row lead={<a.icon className="size-4" />} title={a.label} />
                    </CommandItem>
                  ))}
                </CommandGroup>
              )}

              {results.pages.length > 0 && (
                <CommandGroup heading="Go to">
                  {results.pages.map((p) => (
                    <CommandItem key={p.href} value={p.href} onSelect={() => go(p.href)}>
                      <Row lead={<p.icon className="size-4" />} title={p.label} detail={q ? p.detail : null} />
                    </CommandItem>
                  ))}
                </CommandGroup>
              )}

              {nothing && <p className="px-2.5 py-6 text-center text-caption text-muted-foreground">No results</p>}
            </CommandList>
          </Command>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
