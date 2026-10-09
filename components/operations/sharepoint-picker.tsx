'use client'

/**
 * The document-library dropdown for a migration's source and destination:
 * every library on the site, listed once the address looks like a site.
 * Folders are typed, not browsed.
 *
 * Shared by the Modern and Classic migration forms.
 */

import { useEffect, useState } from 'react'
import { ChevronDown, Library, RefreshCw } from 'lucide-react'

import { cn } from '@/lib/utils'
import { ApiError, listSharePointLibraries } from '@/lib/api/client'
import type { SharePointLibrary } from '@/lib/api/types'
import { Button } from '@/components/ui/button'

const isSiteUrl = (url: string) => /^https:\/\/[^/]+\.sharepoint\.[^/]+(\/.*)?$/i.test(url.trim())

function message(cause: unknown, fallback: string) {
  return cause instanceof ApiError ? cause.message : fallback
}

/** The document libraries on a site, as a select. Loads when the address looks like a site. */
export function LibrarySelect({
  siteUrl,
  value,
  onChange,
  name,
  selectClassName,
}: {
  siteUrl: string
  value: string
  onChange: (library: string) => void
  name: string
  /** The form's own select styling. */
  selectClassName?: string
}) {
  const [libraries, setLibraries] = useState<SharePointLibrary[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const url = siteUrl.trim().replace(/\/+$/, '')
  const valid = isSiteUrl(url)

  useEffect(() => {
    setLibraries(null)
    setError(null)
    if (!valid) return
    const controller = new AbortController()
    // Typing a URL shouldn't fire a request per keystroke.
    const timer = setTimeout(() => {
      listSharePointLibraries(url, controller.signal)
        .then((libs) => {
          setLibraries(libs)
          if (!libs.some((l) => l.name === value)) {
            onChange(libs.find((l) => l.name === 'Documents')?.name ?? libs[0]?.name ?? '')
          }
        })
        .catch((cause) => {
          if (!controller.signal.aborted) setError(message(cause, 'Could not list the libraries on that site.'))
        })
    }, 400)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
    // `value` and `onChange` are read when the list arrives, not watched.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, valid, attempt])

  return (
    <div className="flex flex-col gap-1.5">
      <div className="relative">
        <Library
          className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden
        />
        <select
          name={name}
          aria-label="Document library"
          value={libraries ? value : ''}
          onChange={(e) => onChange(e.target.value)}
          disabled={!libraries || libraries.length === 0}
          className={cn(
            'w-full appearance-none border border-input outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50',
            selectClassName,
            // After the form's own style, so the icon keeps its room.
            'pr-9 pl-9',
          )}
        >
          {!libraries ? (
            <option value="">
              {!valid ? 'Enter the site address first' : error ? 'Couldn’t load libraries' : 'Loading libraries…'}
            </option>
          ) : libraries.length === 0 ? (
            <option value="">No document libraries on this site</option>
          ) : (
            libraries.map((l) => (
              <option key={l.id} value={l.name}>
                {l.name}
              </option>
            ))
          )}
        </select>
        <ChevronDown
          className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-foreground/70"
          aria-hidden
        />
      </div>
      {error && (
        <span className="flex flex-wrap items-center gap-2 text-xs text-destructive" data-testid="library-error">
          {error}
          <Button type="button" size="xs" variant="outline" onClick={() => setAttempt((a) => a + 1)}>
            <RefreshCw aria-hidden />
            Retry
          </Button>
        </span>
      )}
    </div>
  )
}

export { isSiteUrl }
