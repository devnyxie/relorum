import * as React from 'react'
import { Tooltip } from '@base-ui/react/tooltip'
import { Info } from 'lucide-react'

// Fixed styles for two specific tooltip kinds, not a variant-configurable
// primitive like components/ui/button.tsx - each composes the full Base UI
// part tree once rather than exposing it, matching how multi-part Base UI
// components are otherwise used inline in this codebase (see Dialog in
// command-palette.tsx).

export function InfoTooltip({ content }: { content: React.ReactNode }) {
  return (
    <Tooltip.Provider delay={200}>
      <Tooltip.Root>
        <Tooltip.Trigger
          className="inline-flex items-center justify-center text-faint outline-none hover:text-muted-foreground focus-visible:text-muted-foreground"
          aria-label="More info"
        >
          <Info className="size-3" />
        </Tooltip.Trigger>
        <Tooltip.Portal>
          {/* pointer-events-auto: guards against inheriting
              body.style.pointerEvents = "none" from an ancestor
              Dialog/Drawer, same as popover.tsx/dialog.tsx.
              z-(--z-popover) lives on the Positioner (see popover.tsx's
              identical comment) - the Popup underneath computes as
              position: static, where z-index has no effect. */}
          <Tooltip.Positioner sideOffset={8} className="pointer-events-auto z-(--z-popover)">
            <Tooltip.Popup className="w-72 rounded-lg border border-border bg-popover px-3 py-2.5 text-caption leading-relaxed text-popover-foreground shadow-(--shadow-elevated) duration-100 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0">
              {content}
            </Tooltip.Popup>
          </Tooltip.Positioner>
        </Tooltip.Portal>
      </Tooltip.Root>
    </Tooltip.Provider>
  )
}

// A plain text-label tooltip for an icon-only trigger (e.g. a rail nav
// item) - positioned to the right by default since its one caller so far
// (the sidebar icon rail) hugs the left edge of the window. Pass `render`
// to attach the tooltip to an existing element (a Next.js Link, so it stays
// a real anchor rather than being wrapped in an extra button) instead of
// letting Trigger render its own default `<button>`; pass `className`/
// `onClick` directly instead when there's no such element (a plain action
// button) - only use one or the other, not both, since Base UI's `render`
// takes over the DOM node entirely rather than merging with a sibling
// className.
export function IconTooltip({
  label,
  render,
  className,
  onClick,
  side = 'right',
  children,
}: {
  label: string
  render?: React.ReactElement
  className?: string
  onClick?: () => void
  side?: 'top' | 'right' | 'bottom' | 'left'
  children: React.ReactNode
}) {
  return (
    <Tooltip.Provider delay={300}>
      <Tooltip.Root>
        <Tooltip.Trigger
          render={render}
          className={className}
          onClick={onClick}
          aria-label={render ? undefined : label}
        >
          {children}
        </Tooltip.Trigger>
        <Tooltip.Portal>
          <Tooltip.Positioner side={side} sideOffset={10} className="pointer-events-auto z-(--z-popover)">
            <Tooltip.Popup className="whitespace-nowrap rounded-md border border-border bg-popover px-2 py-1 text-caption text-popover-foreground shadow-(--shadow-elevated) duration-100 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0">
              {label}
            </Tooltip.Popup>
          </Tooltip.Positioner>
        </Tooltip.Portal>
      </Tooltip.Root>
    </Tooltip.Provider>
  )
}
