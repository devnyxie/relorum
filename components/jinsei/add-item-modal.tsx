'use client'

import { useState } from 'react'
import { ScanLine, Link2, PenLine, ChevronLeft, X } from 'lucide-react'
import {
  type ItemType,
  CATEGORIES,
  TYPE_META,
} from '@/lib/jinsei'
import { cn } from '@/lib/utils'
import { ItemIcon } from './item-icon'

const TYPES: ItemType[] = [
  'consumable',
  'subscription',
  'durable',
  'obligation',
]

export function AddItemModal({
  onClose,
  onSave,
}: {
  onClose: () => void
  onSave: (draft: {
    name: string
    type: ItemType
    category: string
    notes?: string
  }) => void
}) {
  const [mode, setMode] = useState<'choose' | 'manual'>('choose')
  const [name, setName] = useState('')
  const [type, setType] = useState<ItemType>('consumable')
  const [category, setCategory] = useState(CATEGORIES[0].name)
  const [notes, setNotes] = useState('')

  const canSave = name.trim().length > 0

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="absolute inset-0 bg-background/70 backdrop-blur-sm"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Add item"
        className="relative w-full max-w-md rounded-xl border border-border bg-popover p-5 duration-150 animate-in fade-in zoom-in-95"
      >
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            {mode === 'manual' && (
              <button
                type="button"
                aria-label="Back"
                onClick={() => setMode('choose')}
                className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-card hover:text-foreground"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
            )}
            <h2 className="text-[15px] font-medium text-foreground">
              {mode === 'choose' ? 'Add item' : 'Add manually'}
            </h2>
          </div>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-card hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {mode === 'choose' ? (
          <div className="flex flex-col gap-2">
            <ChoiceRow
              icon={<ScanLine className="h-4 w-4" />}
              title="Scan barcode"
              subtitle="Point your camera at a product"
              onClick={() => setMode('manual')}
            />
            <ChoiceRow
              icon={<Link2 className="h-4 w-4" />}
              title="Paste product URL"
              subtitle="Import details from a link"
              onClick={() => setMode('manual')}
            />
            <ChoiceRow
              icon={<PenLine className="h-4 w-4" />}
              title="Add manually"
              subtitle="Enter the details yourself"
              onClick={() => setMode('manual')}
            />
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <Field label="Name">
              <div className="flex items-center gap-2.5">
                <ItemIcon
                  item={{ name: name || 'Item', category, type }}
                  size="md"
                  className="shrink-0"
                />
                <input
                  autoFocus
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Toothpaste, Netflix…"
                  className="w-full rounded-md border border-border bg-card px-3 py-2 text-[13px] text-foreground placeholder:text-faint focus:border-accent focus:outline-none"
                />
              </div>
            </Field>

            <Field label="Type">
              <div className="flex rounded-md border border-border p-0.5">
                {TYPES.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setType(t)}
                    className={cn(
                      'flex flex-1 items-center justify-center gap-1.5 rounded-[5px] py-1.5 text-[12px] capitalize transition-colors',
                      type === t
                        ? 'bg-card text-foreground'
                        : 'text-muted-foreground hover:text-foreground',
                    )}
                  >
                    <span
                      className={cn(
                        'h-1.5 w-1.5 rounded-full',
                        TYPE_META[t].dotClass,
                      )}
                    />
                    {t}
                  </button>
                ))}
              </div>
            </Field>

            <Field label="Category">
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-md border border-border bg-card px-3 py-2 text-[13px] text-foreground focus:border-accent focus:outline-none"
              >
                {CATEGORIES.map((c) => (
                  <option key={c.id} value={c.name} className="bg-popover">
                    {c.name}
                  </option>
                ))}
              </select>
            </Field>

            <Field label="Notes (optional)">
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={2}
                placeholder="Anything worth remembering"
                className="w-full resize-none rounded-md border border-border bg-card px-3 py-2 text-[13px] text-foreground placeholder:text-faint focus:border-accent focus:outline-none"
              />
            </Field>

            <button
              type="button"
              disabled={!canSave}
              onClick={() =>
                onSave({
                  name: name.trim(),
                  type,
                  category,
                  notes: notes.trim() || undefined,
                })
              }
              className="mt-1 w-full rounded-md bg-accent py-2.5 text-[13px] font-medium text-accent-foreground transition-opacity hover:opacity-90 disabled:opacity-40"
            >
              Save
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

function ChoiceRow({
  icon,
  title,
  subtitle,
  onClick,
}: {
  icon: React.ReactNode
  title: string
  subtitle: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex items-center gap-3 rounded-lg border border-border p-3 text-left transition-colors hover:bg-card"
    >
      <span className="flex h-9 w-9 items-center justify-center rounded-md bg-card text-muted-foreground">
        {icon}
      </span>
      <span className="flex flex-col">
        <span className="text-[13px] text-foreground">{title}</span>
        <span className="text-[11px] text-faint">{subtitle}</span>
      </span>
    </button>
  )
}

function Field({
  label,
  children,
}: {
  label: string
  children: React.ReactNode
}) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-[11px] font-medium uppercase tracking-wide text-faint">
        {label}
      </span>
      {children}
    </label>
  )
}
