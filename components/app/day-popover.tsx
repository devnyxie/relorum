'use client'

import { useLayoutEffect, useRef, useState } from 'react'
import {
  type Item,
  monthName,
  occurrencesOn,
  TYPE_META,
  EVENT_LABELS,
} from '@/lib/domain'
import { cn } from '@/lib/utils'

export function DayPopover({
  date,
  rect,
  items,
  onClose,
  onSelectItem,
}: {
  date: Date
  rect: DOMRect
  items: Item[]
  onClose: () => void
  onSelectItem: (id: string) => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ top: number; left: number }>({
    top: rect.bottom + 6,
    left: rect.left,
  })

  const occ = occurrencesOn(items, date)

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const w = el.offsetWidth
    const h = el.offsetHeight
    const margin = 8
    let left = rect.left
    let top = rect.bottom + 6
    if (left + w > window.innerWidth - margin) {
      left = window.innerWidth - w - margin
    }
    if (top + h > window.innerHeight - margin) {
      top = rect.top - h - 6
    }
    setPos({ top: Math.max(margin, top), left: Math.max(margin, left) })
  }, [rect])

  return (
    <>
      <div
        className="fixed inset-0 z-40"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        ref={ref}
        role="dialog"
        aria-label={`Items on ${monthName(date.getMonth())} ${date.getDate()}`}
        style={{ top: pos.top, left: pos.left }}
        className="fixed z-50 w-64 rounded-lg border border-border bg-popover p-3 shadow-xl shadow-black/40"
      >
        <div className="mb-2 flex items-baseline justify-between">
          <span className="text-[13px] font-medium text-foreground">
            {monthName(date.getMonth())} {date.getDate()}
          </span>
          <span className="text-[11px] text-faint">
            {occ.length} {occ.length === 1 ? 'item' : 'items'}
          </span>
        </div>

        {occ.length === 0 ? (
          <p className="py-3 text-center text-[12px] text-faint">
            Nothing due
          </p>
        ) : (
          <ul className="flex flex-col gap-0.5">
            {occ.map((o, idx) => (
              <li key={`${o.item.id}-${idx}`}>
                <button
                  type="button"
                  onClick={() => onSelectItem(o.item.id)}
                  className="flex w-full items-center gap-2 rounded-md px-1.5 py-1.5 text-left transition-colors hover:bg-raised"
                >
                  <span
                    className={cn(
                      'h-1.5 w-1.5 shrink-0 rounded-full',
                      TYPE_META[o.item.type].dotClass,
                    )}
                  />
                  <span className="flex-1 truncate text-[13px] text-foreground">
                    {o.item.name}
                    {o.count && <span className="text-faint"> ×{o.count}</span>}
                  </span>
                  <span className="shrink-0 text-[11px] text-muted-foreground">
                    {o.kind === 'predicted'
                      ? 'due'
                      : EVENT_LABELS[o.event!.kind]}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  )
}
