'use client'

import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { ChevronsUpDown, Search } from 'lucide-react'

import { cn } from '@/lib/utils'
import { valueOf } from '@/lib/create-answers'

/** Someone the picker can't offer, and why: `text` in full, or the name followed by `reason`. */
export interface Unavailable {
  label: string
  hint?: string
  reason: string
  text?: string
}

export interface PickerChoice {
  label: string
  hint?: string
  /** What choosing it returns, when that isn't the label (two people can share a name). */
  value?: string
  /** A mark shown before the label, e.g. a workspace type's logo. */
  mark?: React.ReactNode
}

/** Every word typed is somewhere in the label or hint, in any order ("smith john" finds John Smith). */
function matches(c: { label: string; hint?: string }, q: string) {
  const text = `${c.label} ${c.hint ?? ''}`.toLowerCase()
  return q.split(/\s+/).every((word) => text.includes(word))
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
  onSearch,
  unavailable,
}: {
  choices: PickerChoice[]
  onChoose: (value: string) => void
  placeholder?: string
  autoFocus?: boolean
  /** The open list's height in px (0 when closed), so the conversation can make room for it. */
  onPopupChange?: (height: number) => void
  /** For a list too long to load (the directory): called as the person types, and resolves to
   *  the choices found once they have been added to `choices`. */
  onSearch?: (query: string, signal: AbortSignal) => Promise<string[]>
  /** Someone who can't be chosen here, and why: said when the search matches them. */
  /** People who can't be chosen, each shown with why when the search finds them. */
  unavailable?: Unavailable[]
}) {
  const id = useId()
  const listId = `${id}-list`
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const popupRef = useRef<HTMLDivElement>(null)
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)

  // The directory is searched on the server, as in the other people pickers. What it found is kept
  // by value: it also matches fields not shown here (a mail address that isn't the sign-in name).
  const [searching, setSearching] = useState(false)
  const [searchFailed, setSearchFailed] = useState(false)
  const [found, setFound] = useState<string[]>([])
  useEffect(() => {
    const term = query.trim()
    setSearchFailed(false)
    setFound([])
    if (!onSearch || !term) {
      setSearching(false)
      return
    }
    const controller = new AbortController()
    setSearching(true)
    const timer = setTimeout(() => {
      onSearch(term, controller.signal)
        .then((values) => {
          if (!controller.signal.aborted) setFound(values)
        })
        .catch(() => {
          if (!controller.signal.aborted) setSearchFailed(true)
        })
        .finally(() => {
          if (!controller.signal.aborted) setSearching(false)
        })
    }, 250)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [query, onSearch])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return choices
    return choices.filter((c) => matches(c, q) || found.includes(valueOf(c)))
  }, [choices, query, found])

  const excluded = query.trim() ? (unavailable ?? []).filter((u) => matches(u, query.trim().toLowerCase())) : []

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
    onChoose(valueOf(choice))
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
                key={valueOf(choice)}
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
            {excluded.map((u) => (
              <li key={`${u.label}-${u.hint ?? ''}`} role="presentation" className="px-3 py-2 text-sm text-muted-foreground" data-testid="picker-unavailable">
                {u.text ?? `${u.label} ${u.reason}`}
              </li>
            ))}
            {filtered.length === 0 && (searching || searchFailed || !excluded.length) && (
              <li role="presentation" className="px-3 py-2 text-sm text-muted-foreground">
                {searching
                  ? 'Searching the directory…'
                  : searchFailed
                    ? 'The directory couldn’t be searched. Try again.'
                    : `No options match “${query.trim()}”.`}
              </li>
            )}
          </ul>
          <p className="border-t border-border px-3 py-1.5 text-xs text-muted-foreground">
            {onSearch ? 'Type a name or email to search everyone' : `${filtered.length} of ${choices.length}`} · ↑↓ to move · Enter to choose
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
