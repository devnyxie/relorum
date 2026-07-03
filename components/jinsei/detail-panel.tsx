'use client'

import {
  X,
  ShoppingBag,
  CreditCard,
  Package,
  Bell,
  RefreshCw,
  type LucideIcon,
} from 'lucide-react'
import {
  type Item,
  type ItemType,
  TYPE_META,
  EVENT_LABELS,
  agoLabel,
  shortDate,
  formatPrice,
} from '@/lib/jinsei'
import { cn } from '@/lib/utils'

const TYPE_ICON: Record<ItemType, LucideIcon> = {
  consumable: ShoppingBag,
  subscription: CreditCard,
  durable: Package,
  obligation: Bell,
}

export function DetailPanel({
  item,
  onClose,
  onLog,
}: {
  item: Item
  onClose: () => void
  onLog: () => void
}) {
  const meta = TYPE_META[item.type]
  const Icon = TYPE_ICON[item.type]

  return (
    <aside className="flex h-full w-[300px] shrink-0 flex-col border-l border-border bg-surface duration-200 animate-in slide-in-from-right">
      {/* Header */}
      <div className="relative border-b border-border p-5">
        <button
          type="button"
          aria-label="Close panel"
          onClick={onClose}
          className="absolute right-3 top-3 rounded-md p-1 text-muted-foreground transition-colors hover:bg-card hover:text-foreground"
        >
          <X className="h-4 w-4" />
        </button>

        <div
          className="flex h-12 w-12 items-center justify-center rounded-xl"
          style={{ backgroundColor: `color-mix(in oklab, ${meta.colorVar} 22%, transparent)` }}
        >
          <Icon className="h-5 w-5" style={{ color: meta.colorVar }} />
        </div>

        <h2 className="mt-3 text-[16px] font-medium text-foreground">
          {item.name}
        </h2>
        <div className="mt-2 flex items-center gap-2">
          <span
            className="rounded-full px-2 py-0.5 text-[11px] capitalize"
            style={{
              backgroundColor: `color-mix(in oklab, ${meta.colorVar} 18%, transparent)`,
              color: meta.colorVar,
            }}
          >
            {meta.label}
          </span>
          <span className="text-[12px] text-muted-foreground">
            {item.category}
          </span>
        </div>
      </div>

      {/* Stat cards */}
      <div className="grid grid-cols-3 gap-2 p-4">
        <Stat label="Avg interval" value={`${item.avgIntervalDays} days`} />
        <Stat label="Last logged" value={agoLabel(item.lastLogged)} />
        <Stat label="Predicted" value={shortDate(item.predictedNext)} />
      </div>

      {item.notes && (
        <p className="px-4 pb-2 text-[12px] leading-relaxed text-muted-foreground">
          {item.notes}
        </p>
      )}

      {/* History */}
      <div className="min-h-0 flex-1 overflow-auto px-4">
        <h3 className="px-1 pb-2 pt-2 text-[11px] font-medium uppercase tracking-widest text-faint">
          History
        </h3>
        <ul>
          {item.history.map((e, i) => (
            <li
              key={e.id}
              className={cn(
                'flex items-center gap-3 py-2.5',
                i !== item.history.length - 1 && 'border-b border-border',
              )}
            >
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-card">
                <RefreshCw className="h-3.5 w-3.5 text-muted-foreground" />
              </span>
              <div className="flex flex-1 flex-col">
                <span className="text-[13px] text-foreground">
                  {EVENT_LABELS[e.kind]}
                </span>
                <span className="text-[11px] text-faint">
                  {shortDate(e.date)}
                </span>
              </div>
              {e.price != null && (
                <span className="text-[12px] tabular-nums text-muted-foreground">
                  {formatPrice(e.price)}
                </span>
              )}
            </li>
          ))}
        </ul>
      </div>

      {/* Actions */}
      <div className="flex flex-col gap-2 border-t border-border p-4">
        <button
          type="button"
          onClick={onLog}
          className="w-full rounded-md bg-accent py-2.5 text-[13px] font-medium text-accent-foreground transition-opacity hover:opacity-90"
        >
          Log replacement
        </button>
        <button
          type="button"
          className="w-full rounded-md py-2 text-[13px] text-muted-foreground transition-colors hover:bg-card hover:text-foreground"
        >
          Edit item
        </button>
      </div>
    </aside>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-md border border-border p-2.5">
      <span className="text-[10px] uppercase tracking-wide text-faint">
        {label}
      </span>
      <span className="text-[13px] font-medium text-foreground">{value}</span>
    </div>
  )
}
