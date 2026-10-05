'use client'

import {
  type Item,
  TODAY,
  monthName,
  monthGrid,
  sameDay,
  occurrencesOn,
  TYPE_META,
} from '@/lib/domain'
import { cn } from '@/lib/utils'

export function YearView({
  items,
  cursor,
  selectedDay,
  onSelectMonth,
}: {
  items: Item[]
  cursor: Date
  selectedDay: Date
  onSelectMonth: (monthIndex: number) => void
}) {
  const year = cursor.getFullYear()
  const miniWeekdays = ['M', 'T', 'W', 'T', 'F', 'S', 'S']

  return (
    <div className="grid min-h-full auto-rows-fr grid-cols-2 gap-4 p-6 sm:grid-cols-3 lg:grid-cols-4">
      {Array.from({ length: 12 }, (_, m) => {
        const monthDate = new Date(year, m, 1)
        const grid = monthGrid(monthDate)
        return (
          <button
            type="button"
            key={m}
            onClick={() => onSelectMonth(m)}
            className="flex h-full flex-col rounded-lg border border-transparent p-2 text-left transition-colors hover:border-border hover:bg-card/40"
          >
            <span className="mb-2 px-1 text-footnote font-medium text-foreground">
              {monthName(m)}
            </span>
            <div className="grid flex-1 grid-cols-7 content-between gap-y-0.5">
              {miniWeekdays.map((d, idx) => (
                <span
                  key={idx}
                  className="text-center text-caption2 font-medium uppercase text-faint"
                >
                  {d}
                </span>
              ))}
              {grid.map((day) => {
                const inMonth = day.getMonth() === m
                const isToday = sameDay(day, TODAY)
                const isSelected = sameDay(day, selectedDay)
                const occ = inMonth ? occurrencesOn(items, day) : []
                const dotType = occ[0]?.item.type
                return (
                  <span
                    key={day.toISOString()}
                    className="relative flex flex-col items-center"
                  >
                    <span
                      className={cn(
                        'flex h-4 w-4 items-center justify-center rounded-full text-caption2 tabular-nums',
                        !inMonth && 'text-transparent',
                        inMonth && isToday && 'bg-accent text-accent-foreground',
                        inMonth && !isToday && isSelected && 'bg-card text-foreground',
                        inMonth && !isToday && !isSelected && 'text-muted-foreground',
                      )}
                    >
                      {day.getDate()}
                    </span>
                    <span className="flex h-[3px] items-center">
                      {inMonth && dotType && !isToday && (
                        <span
                          className={cn(
                            'h-[3px] w-[3px] rounded-full',
                            TYPE_META[dotType].dotClass,
                          )}
                        />
                      )}
                    </span>
                  </span>
                )
              })}
            </div>
          </button>
        )
      })}
    </div>
  )
}
