import { Tooltip } from '@base-ui/react/tooltip'
import { Info } from 'lucide-react'

// A single fixed style, not a variant-configurable primitive like
// components/ui/button.tsx - there's only one kind of tooltip in this app
// (a hover info icon), so this composes the full Base UI part tree once
// rather than exposing it, matching how multi-part Base UI components are
// otherwise used inline in this codebase (see Dialog in command-palette.tsx).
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
          <Tooltip.Positioner sideOffset={8}>
            <Tooltip.Popup className="z-50 w-72 rounded-lg border border-border bg-popover px-3 py-2.5 text-[12px] leading-relaxed text-popover-foreground shadow-(--shadow-elevated) duration-100 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0">
              {content}
            </Tooltip.Popup>
          </Tooltip.Positioner>
        </Tooltip.Portal>
      </Tooltip.Root>
    </Tooltip.Provider>
  )
}
