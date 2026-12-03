'use client'

import { useEffect, useState } from 'react'

import { isApiConfigured, request, v1 } from '@/lib/api/client'

/**
 * The navigation's badges for the signed-in person (`GET /me/counters`):
 * only what they may review, remediate or decide, never the tenant's totals.
 * Read once per page load and shared by both themes' sidebars. `null` while
 * loading or when the service doesn't answer: then no badge is shown.
 */
export type Counters = Record<string, number>

let shared: Promise<Counters | null> | null = null

function load(): Promise<Counters | null> {
  if (!isApiConfigured) return Promise.resolve(null)
  shared ??= request<Counters>(v1('/me/counters')).catch(() => null)
  return shared
}

/** Read the badges again (after a decision or a review changes them). */
export function forgetCounters() {
  shared = null
}

export function useMyCounters(): Counters | null {
  const [value, setValue] = useState<Counters | null>(null)
  useEffect(() => {
    let live = true
    void load().then((c) => live && setValue(c))
    return () => {
      live = false
    }
  }, [])
  return value
}
