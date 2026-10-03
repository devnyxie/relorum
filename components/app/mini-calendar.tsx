'use client'

import { useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import {
  type Item,
  TODAY,
  WEEKDAYS,
  monthName,
  monthGrid,
  addMonths,
  sameDay,
  occurrencesOn,
  TYPE_META,
} from '@/lib/domain'
import { cn } from '@/lib/utils'

export function MiniCalendar({
  items,
  selectedDay,
  onSelectDay,
}: {
  items: Item[]
  selectedDay: Date | null
  onSelectDay: (d: Date) => void
}) {
  const [month, setMonth] = useState<Date>(
    new Date(TODAY.getFullYear(), TODAY.getMonth(), 1),
  )
  const grid = monthGrid(month)

  return (
    <div className="select-none">
      <div className="mb-2 flex items-center justify-between px-1">
        <span className="text-footnote font-medium text-foreground">
          {monthName(month.getMonth())} {month.getFullYear()}
        </span>
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            aria-label="Previous month"
            onClick={() => setMonth((m) => addMonths(m, -1))}
            className="rounded p-1 text-muted-foreground transition-colors hover:text-foreground"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            aria-label="Next month"
            onClick={() => setMonth((m) => addMonths(m, 1))}
            className="rounded p-1 text-muted-foreground transition-colors hover:text-foreground"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-7 gap-y-1">
        {WEEKDAYS.map((d) => (
          <div
            key={d}
            className="text-center text-caption2 font-medium uppercase tracking-wider text-faint"
          >
            {d[0]}
          </div>
        ))}

        {grid.map((day) => {
          const inMonth = day.getMonth() === month.getMonth()
          const isToday = sameDay(day, TODAY)
          const isSelected = selectedDay && sameDay(day, selectedDay)
          const occ = occurrencesOn(items, day)
          const dotType = occ[0]?.item.type
          return (
            <button
              type="button"
              key={day.toISOString()}
              onClick={() => onSelectDay(day)}
              className="relative flex flex-col items-center justify-start pt-0.5"
            >
              <span
                className={cn(
                  'flex h-6 w-6 items-center justify-center rounded-full text-caption2 tabular-nums transition-colors',
                  !inMonth && 'text-faint/60',
                  inMonth && !isToday && 'text-muted-foreground',
                  isToday && 'bg-accent text-accent-foreground',
                  !isToday && isSelected && 'border-2 border-accent text-foreground',
                  !isToday && inMonth && 'hover:bg-card hover:text-foreground',
                )}
              >
                {day.getDate()}
              </span>
              <span className="mt-0.5 flex h-1 items-center justify-center">
                {dotType && (
                  <span
                    className={cn('h-1 w-1 rounded-full', TYPE_META[dotType].dotClass)}
                    style={
                      isToday ? { backgroundColor: 'var(--accent)' } : undefined
                    }
                  />
                )}
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
