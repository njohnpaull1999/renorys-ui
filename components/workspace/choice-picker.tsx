'use client'

import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { ChevronsUpDown, Search } from 'lucide-react'

import { cn } from '@/lib/utils'

export interface PickerChoice {
  label: string
  hint?: string
  /** A mark shown before the label, e.g. a workspace type's logo. */
  mark?: React.ReactNode
}

/**
 * A searchable dropdown for a step that offers a fixed set of choices.
 *
 * Replaces a row of pills: a list of people or divisions quickly outgrows the
 * width of the composer, and pills cannot be filtered. This is an ARIA 1.2
 * combobox — the input keeps focus throughout and the highlighted option is
 * announced through `aria-activedescendant` — built by hand rather than
 * pulling in a component library for one control.
 *
 * The list opens *upwards*, since it sits in the composer at the bottom of
 * the screen, and opens on focus so the options are visible without a click,
 * as the pills were. Search matches the label and the hint (a person's UPN, a
 * type's description), so typing an email address finds its owner.
 */
export function ChoicePicker({
  choices,
  onChoose,
  placeholder = 'Search or choose an option…',
  autoFocus = true,
  onPopupChange,
}: {
  choices: PickerChoice[]
  onChoose: (label: string) => void
  placeholder?: string
  autoFocus?: boolean
  /** The open list's height in px (0 when closed), so the conversation can make room for it. */
  onPopupChange?: (height: number) => void
}) {
  const id = useId()
  const listId = `${id}-list`
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const popupRef = useRef<HTMLDivElement>(null)
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return choices
    return choices.filter(
      (c) => c.label.toLowerCase().includes(q) || c.hint?.toLowerCase().includes(q),
    )
  }, [choices, query])

  // Keep the highlight on a real option as the list narrows.
  useEffect(() => {
    setActive((i) => Math.min(i, Math.max(filtered.length - 1, 0)))
  }, [filtered.length])

  useEffect(() => {
    if (!open) return
    listRef.current
      ?.querySelector<HTMLElement>(`[data-index="${active}"]`)
      ?.scrollIntoView({ block: 'nearest' })
  }, [active, open])

  function choose(choice: PickerChoice | undefined) {
    if (!choice) return
    setOpen(false)
    setQuery('')
    onChoose(choice.label)
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault()
        if (!open) setOpen(true)
        else setActive((i) => (filtered.length ? (i + 1) % filtered.length : 0))
        break
      case 'ArrowUp':
        e.preventDefault()
        if (!open) setOpen(true)
        else
          setActive((i) =>
            filtered.length ? (i - 1 + filtered.length) % filtered.length : 0,
          )
        break
      case 'Home':
        if (open) {
          e.preventDefault()
          setActive(0)
        }
        break
      case 'End':
        if (open) {
          e.preventDefault()
          setActive(Math.max(filtered.length - 1, 0))
        }
        break
      case 'Enter':
        if (e.nativeEvent.isComposing) return
        e.preventDefault()
        if (open) choose(filtered[active])
        else setOpen(true)
        break
      case 'Escape':
        if (open) {
          e.preventDefault()
          setOpen(false)
        } else if (query) {
          setQuery('')
        }
        break
    }
  }

  // Report the open list's height (with its 8px gap) so the conversation
  // above can scroll the question clear of it; 0 when closed or gone.
  useEffect(() => {
    if (!onPopupChange) return
    const popup = popupRef.current
    if (!open || !popup) {
      onPopupChange(0)
      return
    }
    const report = () => onPopupChange(popup.offsetHeight + 8)
    const observer = new ResizeObserver(report)
    observer.observe(popup)
    report()
    return () => {
      observer.disconnect()
      onPopupChange(0)
    }
  }, [open, onPopupChange])

  const activeId = open && filtered[active] ? `${id}-opt-${active}` : undefined

  return (
    <div className="relative">
      {open && (
        <div ref={popupRef} className="absolute inset-x-0 bottom-full z-20 mb-2 overflow-hidden rounded-xl border border-border bg-popover text-popover-foreground shadow-lg animate-in fade-in slide-in-from-bottom-1 duration-150">
          <ul
            ref={listRef}
            id={listId}
            role="listbox"
            aria-label="Options"
            className="max-h-64 overflow-y-auto p-1"
          >
            {filtered.map((choice, index) => (
              <li
                key={choice.label}
                id={`${id}-opt-${index}`}
                data-index={index}
                role="option"
                aria-selected={index === active}
                aria-labelledby={`${id}-opt-${index}-label`}
                aria-describedby={choice.hint ? `${id}-opt-${index}-hint` : undefined}
                // mousedown, not click: keeps focus in the input, so the
                // list does not close on blur before the choice registers.
                onMouseDown={(e) => {
                  e.preventDefault()
                  choose(choice)
                }}
                onMouseMove={() => setActive(index)}
                className={cn(
                  'flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-sm',
                  index === active && 'bg-muted text-foreground',
                )}
              >
                {choice.mark && (
                  <span className="flex w-9 shrink-0 justify-center" aria-hidden>
                    {choice.mark}
                  </span>
                )}
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span id={`${id}-opt-${index}-label`} className="font-medium">
                  {choice.label}
                </span>
                {choice.hint && (
                  <span
                    id={`${id}-opt-${index}-hint`}
                    className={cn(
                      'text-xs',
                      'text-muted-foreground',
                    )}
                  >
                    {choice.hint}
                  </span>
                )}
                </span>
              </li>
            ))}
            {filtered.length === 0 && (
              <li role="presentation" className="px-3 py-2 text-sm text-muted-foreground">
                No options match “{query.trim()}”.
              </li>
            )}
          </ul>
          <p className="border-t border-border px-3 py-1.5 text-xs text-muted-foreground">
            {filtered.length} of {choices.length} · ↑↓ to move · Enter to choose
          </p>
        </div>
      )}

      <div
        className={cn(
          'flex h-11 items-center gap-2 rounded-xl border border-input bg-background px-3 transition-colors',
          'focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/30',
        )}
        onMouseDown={(e) => {
          // A click anywhere on the field (not just the text) opens the list.
          if (e.target !== inputRef.current) {
            e.preventDefault()
            inputRef.current?.focus()
          }
          setOpen(true)
        }}
      >
        <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        <input
          ref={inputRef}
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={activeId}
          aria-label={placeholder}
          value={query}
          placeholder={placeholder}
          autoFocus={autoFocus}
          autoComplete="off"
          spellCheck={false}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onChange={(e) => {
            setQuery(e.target.value)
            setActive(0)
            setOpen(true)
          }}
          onKeyDown={onKeyDown}
          className="min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground"
        />
        <ChevronsUpDown className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      </div>
    </div>
  )
}
