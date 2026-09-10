'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

import { ApiError, isApiConfigured } from '@/lib/api/client'

export interface ApiState<T> {
  data: T | null
  error: string | null
  loading: boolean
  /** Where the rendered data came from — surfaced to the user, not inferred. */
  source: 'live' | 'demo'
  refresh: () => void
}

/**
 * Fetch once from the API, with demo fallback.
 *
 * When no API is configured the fetch is skipped entirely and `source` is
 * `demo`, so components render the seed data without a failed request first.
 * When one *is* configured but fails, the error is surfaced rather than
 * silently swapped for demo data — a backend that is down should look
 * different from one that was never attached.
 */
export function useApi<T>(
  fetcher: (signal?: AbortSignal) => Promise<T>,
  deps: unknown[] = [],
): ApiState<T> {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(isApiConfigured)
  const [nonce, setNonce] = useState(0)

  const refresh = useCallback(() => setNonce((n) => n + 1), [])

  useEffect(() => {
    if (!isApiConfigured) {
      setLoading(false)
      return
    }
    const controller = new AbortController()
    let active = true

    setLoading(true)
    fetcher(controller.signal)
      .then((result) => {
        if (!active) return
        setData(result)
        setError(null)
      })
      .catch((cause: unknown) => {
        if (!active || controller.signal.aborted) return
        setError(
          cause instanceof ApiError
            ? cause.message
            : 'Unexpected error talking to the Polaris API.',
        )
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
      controller.abort()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nonce, ...deps])

  return {
    data,
    error,
    loading,
    source: isApiConfigured && data !== null ? 'live' : 'demo',
    refresh,
  }
}

/**
 * Poll a resource until `done` returns true.
 *
 * Used to follow a provisioning run. Polling stops on completion, on error and
 * on unmount; the interval is cleared through a ref so a re-render mid-run does
 * not leave a second timer behind.
 */
export function usePolling<T>(
  fetcher: (signal?: AbortSignal) => Promise<T>,
  options: {
    enabled: boolean
    intervalMs?: number
    done: (value: T) => boolean
    onUpdate: (value: T) => void
    onError?: (message: string) => void
  },
) {
  const { enabled, intervalMs = 1200, done, onUpdate, onError } = options

  // Held in refs so changing callbacks do not restart the timer mid-poll.
  const doneRef = useRef(done)
  const updateRef = useRef(onUpdate)
  const errorRef = useRef(onError)
  doneRef.current = done
  updateRef.current = onUpdate
  errorRef.current = onError

  useEffect(() => {
    if (!enabled) return
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout> | undefined
    let active = true

    const tick = async () => {
      try {
        const value = await fetcher(controller.signal)
        if (!active) return
        updateRef.current(value)
        if (doneRef.current(value)) return
        timer = setTimeout(tick, intervalMs)
      } catch (cause: unknown) {
        if (!active || controller.signal.aborted) return
        errorRef.current?.(
          cause instanceof ApiError
            ? cause.message
            : 'Lost contact with the Polaris API while provisioning.',
        )
      }
    }

    tick()

    return () => {
      active = false
      controller.abort()
      if (timer) clearTimeout(timer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, intervalMs])
}
