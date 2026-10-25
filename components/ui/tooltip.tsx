import * as React from 'react'
import { Tooltip as TooltipPrimitive } from '@base-ui/react/tooltip'
import { Info } from 'lucide-react'
import { cn } from '@/lib/utils'

export function InfoTooltip({ content }: { content: React.ReactNode }) {
  return (
    <TooltipPrimitive.Provider delay={200}>
      <TooltipPrimitive.Root>
        <TooltipPrimitive.Trigger
          className="inline-flex items-center justify-center text-faint outline-none hover:text-muted-foreground focus-visible:text-muted-foreground"
          aria-label="More info"
        >
          <Info className="size-3" />
        </TooltipPrimitive.Trigger>
        <TooltipPrimitive.Portal>
          {/* pointer-events-auto: guards against inheriting
              body.style.pointerEvents = "none" from an ancestor
              Dialog/Drawer, same as popover.tsx/dialog.tsx.
              z-(--z-popover) lives on the Positioner (see popover.tsx's
              identical comment) - the Popup underneath computes as
              position: static, where z-index has no effect. */}
          <TooltipPrimitive.Positioner sideOffset={8} className="pointer-events-auto z-(--z-popover)">
            <TooltipPrimitive.Popup className="w-72 rounded-lg border border-border bg-popover px-3 py-2.5 text-caption leading-relaxed text-popover-foreground shadow-(--shadow-elevated) duration-100 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0">
              {content}
            </TooltipPrimitive.Popup>
          </TooltipPrimitive.Positioner>
        </TooltipPrimitive.Portal>
      </TooltipPrimitive.Root>
    </TooltipPrimitive.Provider>
  )
}

const POPUP_CLASS =
  'whitespace-nowrap rounded-md border border-border bg-popover px-2 py-1 text-caption text-popover-foreground shadow-(--shadow-elevated) duration-100 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0'

// Composable parts for callers that own the trigger (the sidebar). Wrap a
// group of them in one TooltipProvider so moving between triggers skips the
// delay after the first.
export const TooltipProvider = TooltipPrimitive.Provider
export const TooltipTrigger = TooltipPrimitive.Trigger

export function Tooltip(props: TooltipPrimitive.Root.Props) {
  return <TooltipPrimitive.Root {...props} />
}

export function TooltipContent({
  side = 'top',
  align = 'center',
  sideOffset = 10,
  className,
  ...props
}: TooltipPrimitive.Popup.Props & Pick<TooltipPrimitive.Positioner.Props, 'side' | 'align' | 'sideOffset'>) {
  return (
    <TooltipPrimitive.Portal>
      <TooltipPrimitive.Positioner side={side} align={align} sideOffset={sideOffset} className="pointer-events-auto z-(--z-popover)">
        <TooltipPrimitive.Popup className={cn(POPUP_CLASS, className)} {...props} />
      </TooltipPrimitive.Positioner>
    </TooltipPrimitive.Portal>
  )
}

// A plain text-label tooltip for an icon-only trigger. Pass `render` to
// attach the tooltip to an existing element (a Next.js Link, so it stays a
// real anchor rather than being wrapped in an extra button) instead of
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
    <TooltipProvider delay={300}>
      <Tooltip>
        <TooltipTrigger
          render={render}
          className={className}
          onClick={onClick}
          aria-label={render ? undefined : label}
        >
          {children}
        </TooltipTrigger>
        <TooltipContent side={side}>{label}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  )
}
