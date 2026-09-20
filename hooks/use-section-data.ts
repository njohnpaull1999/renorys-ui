'use client'

import { useEffect } from 'react'

import { useApi } from '@/hooks/use-api'
import { isApiConfigured } from '@/lib/api/client'

/**
 * Data for one dashboard section.
 *
 * There is no sample-data fallback, deliberately. A governance console that can
 * render invented workspaces when the service is unreachable is one that can
 * mislead without anyone noticing — and the person most likely to be misled is
 * the one checking whether something is actually governed. Loading renders
 * skeletons, failure renders empty and reports upward, and the banner says
 * which.
 */
export function useSectionData<T, V>(
  fetcher: (signal?: AbortSignal) => Promise<T[]>,
  map: (item: T) => V,
  onError?: (message: string | null) => void,
): { items: V[]; loading: boolean; error: string | null; live: boolean; refresh: () => void } {
  const { data, error, loading, refresh } = useApi(fetcher)

  useEffect(() => {
    onError?.(
      // An unconfigured app is not a section-level failure; the page-level
      // banner covers it once, rather than every section reporting it.
      isApiConfigured ? error : null,
    )
  }, [error, onError])

  return {
    items: data ? data.map(map) : [],
    loading: isApiConfigured && loading,
    error,
    live: data !== null,
    refresh,
  }
}
