'use client'

import { useLayoutEffect, useRef, useState } from 'react'
import { type Item, monthName, occurrencesOn, goalContributionsOn } from '@/lib/domain'
import type { Goal } from '@/lib/goals-api'
import { DayAgendaList } from './day-agenda-list'

export function DayPopover({
  date,
  rect,
  items,
  goals,
  onClose,
  onSelectItem,
}: {
  date: Date
  rect: DOMRect
  items: Item[]
  goals: Goal[]
  onClose: () => void
  onSelectItem: (id: string) => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ top: number; left: number }>({
    top: rect.bottom + 6,
    left: rect.left,
  })

  const occ = occurrencesOn(items, date)
  const goalOcc = goalContributionsOn(goals, date)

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
        className="pointer-events-auto fixed inset-0 z-(--z-overlay-backdrop)"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        ref={ref}
        role="dialog"
        aria-label={`Items on ${monthName(date.getMonth())} ${date.getDate()}`}
        style={{ top: pos.top, left: pos.left }}
        className="pointer-events-auto fixed z-(--z-overlay-content) w-64 rounded-lg border border-border bg-popover p-3 shadow-xl shadow-black/40"
      >
        <div className="mb-2 flex items-baseline justify-between">
          <span className="text-footnote font-medium text-foreground">
            {monthName(date.getMonth())} {date.getDate()}
          </span>
          <span className="text-caption2 text-faint">
            {occ.length + goalOcc.length} {occ.length + goalOcc.length === 1 ? 'item' : 'items'}
          </span>
        </div>

        <DayAgendaList date={date} items={items} goals={goals} onSelectItem={onSelectItem} />
      </div>
    </>
  )
}
