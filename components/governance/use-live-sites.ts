'use client'

/**
 * The lifecycle preview's sites, minus the ones deleted from the tenant since
 * the snapshot was taken (`lib/mock/site-lifecycle`).
 *
 * Asks the API which site URLs still exist (`POST /governance/site-presence`)
 * and drops only those Microsoft 365 definitely reports gone. Anything unknown
 * (no API, an outage, a site on another host) stays, so the list never empties
 * itself on a bad answer. Shared by the Modern and Classic pages.
 */

import { useEffect, useMemo, useState } from 'react'

import { getSitePresence, isApiConfigured } from '@/lib/api/client'
import { sites, type LifecycleSite } from '@/lib/mock/site-lifecycle'

export function useLiveSites(): LifecycleSite[] {
  const [gone, setGone] = useState<Set<string>>(new Set())

  useEffect(() => {
    if (!isApiConfigured) return
    const controller = new AbortController()
    getSitePresence(
      sites.filter((s) => !s.sample).map((s) => s.url),
      controller.signal,
    )
      .then((r) => setGone(new Set(Object.entries(r.results).filter(([, v]) => v === 'deleted').map(([u]) => u))))
      .catch(() => {
        /* no verdict: keep every site */
      })
    return () => controller.abort()
  }, [])

  return useMemo(() => sites.filter((s) => s.sample || !gone.has(s.url)), [gone])
}
