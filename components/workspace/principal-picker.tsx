'use client'

/**
 * Searchable dropdown of the tenant's people and groups
 * (`GET /directory/principals`). The search runs server-side, debounced,
 * because the directory is too big to filter here.
 */

import { useEffect, useMemo, useState } from 'react'
import { Combobox } from '@base-ui/react/combobox'
import { Loader2, User, Users } from 'lucide-react'

import { cn } from '@/lib/utils'
import { searchPrincipals } from '@/lib/api/client'
import type { DirectoryPrincipal, PrincipalKind } from '@/lib/api/types'
import { Badge } from '@/components/ui/badge'

/** A person's initials, or a group icon. Given no name, a person gets an icon too. */
export function PrincipalIcon({ kind, name }: { kind: PrincipalKind; name?: string }) {
  const Icon = kind === 'group' ? Users : User
  const letters = kind === 'user' && name ? initials(name) : ''
  return (
    <span
      aria-hidden
      className={cn(
        'flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold',
        kind === 'group' ? 'bg-governance-muted text-governance' : 'bg-brand-muted text-primary',
      )}
    >
      {letters || <Icon className="size-4" />}
    </span>
  )
}

function initials(name: string) {
  const words = name.replace(/\(.*?\)/g, '').trim().split(/\s+/).filter((w) => /^\p{L}/u.test(w))
  if (words.length === 0) return ''
  const first = words[0][0]
  const last = words.length > 1 ? words[words.length - 1][0] : ''
  return (first + last).toUpperCase()
}

export function PrincipalPicker({
  value,
  onChange,
  existing,
  existingLabel = 'Has access',
  status,
  kinds,
  members = false,
  guestsOnly = false,
  internalOnly = false,
  noGuests = false,
  placeholder = 'Search people and groups…',
  label = 'Person or group to add',
}: {
  value: DirectoryPrincipal | null
  onChange: (principal: DirectoryPrincipal | null) => void
  /** IDs (or emails) already present: shown, but not selectable. */
  existing?: Set<string>
  existingLabel?: string
  /** What to say about someone, and whether they can still be picked; used before `existing`. */
  status?: (principal: DirectoryPrincipal) => { label: string; disabled: boolean } | null
  /** Only offer these kinds. */
  kinds?: PrincipalKind[]
  /** For naming a Business Owner or Guest Sponsor: external (guest) accounts are never offered. */
  members?: boolean
  /** For a dedicated guest access request: only existing Entra guests are searched and offered. */
  guestsOnly?: boolean
  /** Internal people only (no guests, no groups), without the nomination rules `members` applies. */
  internalOnly?: boolean
  /** Internal people and groups (guests never offered): a workspace's direct add, where guests go by request. */
  noGuests?: boolean
  placeholder?: string
  label?: string
}) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<DirectoryPrincipal[]>([])
  const [searching, setSearching] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    const term = value && query === value.displayName ? '' : query.trim()
    setSearching(true)
    const timer = setTimeout(() => {
      searchPrincipals(term, controller.signal, guestsOnly)
        .then(setResults)
        .catch(() => {
          if (!controller.signal.aborted) setResults([])
        })
        .finally(() => {
          if (!controller.signal.aborted) setSearching(false)
        })
    }, 250)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [query, value, guestsOnly])

  // Clearing the selection from outside (after an add) clears the input too.
  useEffect(() => {
    if (value === null) setQuery('')
  }, [value])

  const items = useMemo(
    () =>
      results.filter(
        (p) =>
          (!kinds || kinds.includes(p.kind)) &&
          !((members || noGuests) && p.guest) &&
          !(guestsOnly && (p.kind !== 'user' || !p.guest)) &&
          !(internalOnly && (p.kind !== 'user' || p.guest)),
      ),
    [results, kinds, members, guestsOnly, internalOnly, noGuests],
  )
  const present = (p: DirectoryPrincipal) =>
    !!existing && (existing.has(p.id) || (!!p.email && existing.has(p.email.toLowerCase())))
  const statusOf = (p: DirectoryPrincipal) => status?.(p) ?? (present(p) ? { label: existingLabel, disabled: true } : null)
  const taken = (p: DirectoryPrincipal) => !!statusOf(p)?.disabled

  return (
    <Combobox.Root<DirectoryPrincipal>
      items={items}
      filter={null}
      value={value}
      onValueChange={(v) => onChange(v)}
      inputValue={query}
      onInputValueChange={setQuery}
      itemToStringLabel={(p) => p.displayName}
      isItemEqualToValue={(a, b) => a.id === b.id}
    >
      <div className="relative flex-1">
        <Combobox.Input
          placeholder={placeholder}
          aria-label={label}
          className="h-8 w-full min-w-0 rounded-lg border border-input bg-background px-2.5 py-1 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
        />
        {searching && (
          <Loader2 className="absolute top-2 right-2 size-4 animate-spin text-muted-foreground" aria-hidden />
        )}
      </div>
      <Combobox.Portal>
        <Combobox.Positioner sideOffset={4} className="isolate z-50 outline-none">
          <Combobox.Popup className="max-h-72 w-(--anchor-width) min-w-64 overflow-y-auto rounded-lg bg-popover p-1 text-popover-foreground shadow-md ring-1 ring-foreground/10">
            <Combobox.Empty className="px-2 py-1.5 text-sm text-muted-foreground empty:hidden">
              {searching ? 'Searching…' : guestsOnly ? 'No existing guests match.' : internalOnly ? 'No colleagues match.' : 'No people or groups match.'}
            </Combobox.Empty>
            <Combobox.List>
              {(p: DirectoryPrincipal) => (
                <Combobox.Item
                  key={p.id}
                  value={p}
                  disabled={taken(p) || (members && !!p.nominationBlocked)}
                  className="group/pick flex cursor-default items-center gap-2 rounded-md px-2 py-1.5 text-sm outline-none select-none data-highlighted:bg-accent data-highlighted:text-accent-foreground"
                >
                  {/* Only the person is dimmed when they can’t be picked: the reason stays readable in every theme. */}
                  <span className="flex min-w-0 flex-1 items-center gap-2 group-data-disabled/pick:opacity-50">
                    <PrincipalIcon kind={p.kind} />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate font-medium">{p.displayName}</span>
                      <span className="truncate text-xs text-muted-foreground">
                        {p.kind === 'group'
                          ? `${p.groupType ?? 'Group'} group${p.email ? ` · ${p.email}` : ''}`
                          : [p.email, p.jobTitle].filter(Boolean).join(' · ')}
                      </span>
                    </span>
                  </span>
                  {p.guest && <Badge variant="outline">Guest</Badge>}
                  {statusOf(p) && <span className="shrink-0 text-xs text-muted-foreground">{statusOf(p)?.label}</span>}
                  {members && p.nominationBlocked && !taken(p) && (
                    <span className="max-w-[14rem] truncate text-xs text-muted-foreground" title={p.nominationBlocked} data-testid="principal-blocked">
                      {p.nominationBlocked}
                    </span>
                  )}
                </Combobox.Item>
              )}
            </Combobox.List>
          </Combobox.Popup>
        </Combobox.Positioner>
      </Combobox.Portal>
    </Combobox.Root>
  )
}
