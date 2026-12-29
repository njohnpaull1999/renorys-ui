'use client'

import { useEffect, useState } from 'react'

import { getUsers } from '@/lib/api/client'
import type { Principal } from '@/lib/api/types'

/**
 * Search the whole directory for people, on the server.
 *
 * `GET /users` without a query returns only its first page, so a picker that
 * filters that page in the browser can't find everyone. `GET /users?q=` searches
 * display name, first name, surname, sign-in name and mail in any word order:
 * this hook sends what was typed there, 250 ms after typing stops, and cancels a
 * search that a newer one replaces. The caller still decides who is eligible.
 */
export function useDirectorySearch(query: string): {
  /** The trimmed query the results belong to ('' when nothing is typed). */
  term: string
  found: Principal[]
  searching: boolean
  failed: boolean
} {
  const term = query.trim()
  const [state, setState] = useState<{ term: string; found: Principal[]; failed: boolean }>({
    term: '',
    found: [],
    failed: false,
  })

  useEffect(() => {
    if (!term) return
    const controller = new AbortController()
    const timer = setTimeout(() => {
      getUsers(term, controller.signal)
        .then((found) => {
          if (controller.signal.aborted) return
          remember(found)
          setState({ term, found, failed: false })
        })
        .catch(() => {
          if (!controller.signal.aborted) setState({ term, found: [], failed: true })
        })
    }, 250)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [term])

  const current = term !== '' && state.term === term
  return {
    term,
    found: current ? state.found : NOBODY,
    searching: term !== '' && !current,
    failed: current && state.failed,
  }
}

const NOBODY: Principal[] = []

/** People already loaded plus more, once each (by sign-in name, case ignored), in that order. */
export function mergePeople(have: Principal[], more: Principal[]): Principal[] {
  const seen = new Set(have.map((p) => p.upn.toLowerCase()))
  const added = more.filter((p) => {
    const key = p.upn.toLowerCase()
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
  return added.length ? [...have, ...added] : have
}

/** Whether a person matches what was typed: every word, in any order, in their name or sign-in name. */
export function matchesPerson(p: Principal, term: string): boolean {
  const hay = `${p.displayName} ${p.upn}`.toLowerCase()
  return term
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((w) => hay.includes(w))
}

/** A short line on the search's progress, or null when there is nothing to say. */
export function directorySearchNote(search: { term: string; searching: boolean; failed: boolean }, shown: number) {
  if (!search.term) return null
  if (search.searching) return 'Searching the directory…'
  if (search.failed) return 'The directory search failed; only people already loaded are shown.'
  if (shown === 0) return `No one in the directory matches “${search.term}”.`
  return null
}

// Everyone a search has found this session, so a chosen person's name can be shown after the
// results that held them have moved on.
const known = new Map<string, Principal>()

function remember(found: Principal[]) {
  for (const p of found) known.set(p.upn.toLowerCase(), p)
}

/** A person some directory search has found, by sign-in name. */
export function rememberedPerson(upn: string | null | undefined): Principal | undefined {
  return upn ? known.get(upn.toLowerCase()) : undefined
}
