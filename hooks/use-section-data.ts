'use client'

import { useEffect } from 'react'

import { useApi } from '@/hooks/use-api'
import { isApiConfigured } from '@/lib/api/client'

/**
 * Data for one dashboard section, with an honest answer about where it came
 * from.
 *
 * The rule this enforces: **sample data is only ever shown when there is no
 * governance service configured at all.** Previously each section rendered the
 * seed workspaces whenever `data` was null — which includes the entire time a
 * real fetch is in flight, and every case where that fetch failed. A console
 * showing seven invented workspaces as a user's real estate is worse than one
 * showing nothing, so:
 *
 * - no API configured  -> sample data, and the banner says so
 * - API configured, loading -> `loading` is true; the caller renders a skeleton
 * - API configured, failed  -> empty, and the error is reported upward
 * - API configured, loaded  -> live data
 */
export function useSectionData<T, V>(
  fetcher: (signal?: AbortSignal) => Promise<T[]>,
  map: (item: T) => V,
  sampleData: V[],
  onError?: (message: string | null) => void,
): { items: V[]; loading: boolean; error: string | null; live: boolean } {
  const { data, error, loading } = useApi(fetcher)

  useEffect(() => {
    onError?.(error)
  }, [error, onError])

  const live = data !== null
  const items = live
    ? data.map(map)
    : isApiConfigured
      ? []
      : sampleData

  return {
    items,
    loading: isApiConfigured && loading,
    error,
    live,
  }
}
