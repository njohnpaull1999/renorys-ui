'use client'

/**
 * Picking content in a SharePoint library, for a migration (ShareGate style).
 *
 * - `LibrarySelect` lists the document libraries on a site.
 * - `LibraryTree` shows the library as a folder tree that loads one level at a
 *   time as folders are opened. On the source side people tick any number of
 *   files and folders (`mode="items"`); on the destination side they choose
 *   the one folder to copy into (`mode="folder"`).
 *
 * Shared by the Modern and Classic migration forms.
 */

import { Fragment, useCallback, useEffect, useState } from 'react'
import { ChevronDown, ChevronRight, File, Folder, FolderOpen, Library, Loader2, RefreshCw, X } from 'lucide-react'

import { cn } from '@/lib/utils'
import { ApiError, listSharePointItems, listSharePointLibraries } from '@/lib/api/client'
import type { SharePointEntry, SharePointLibrary } from '@/lib/api/types'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'

const isSiteUrl = (url: string) => /^https:\/\/[^/]+\.sharepoint\.[^/]+(\/.*)?$/i.test(url.trim())

function message(cause: unknown, fallback: string) {
  return cause instanceof ApiError ? cause.message : fallback
}

function size(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 ** 2) return `${Math.round(bytes / 1024)} KB`
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1)} MB`
  return `${(bytes / 1024 ** 3).toFixed(1)} GB`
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

type Level = { items: SharePointEntry[]; truncated: boolean } | { error: string } | 'loading'

/**
 * A library as a folder tree, loaded one level at a time.
 *
 * `mode="items"`: tick any files and folders (a ticked folder includes
 * everything in it). `mode="folder"`: choose one folder; the root is the
 * library itself.
 */
export function LibraryTree({
  siteUrl,
  library,
  mode,
  selected = [],
  onSelectedChange,
  folder = '',
  onFolderChange,
  testId,
}: {
  siteUrl: string
  library: string
  mode: 'items' | 'folder'
  selected?: string[]
  onSelectedChange?: (paths: string[]) => void
  folder?: string
  onFolderChange?: (path: string) => void
  testId?: string
}) {
  const [levels, setLevels] = useState<Record<string, Level>>({})
  const [open, setOpen] = useState<Set<string>>(new Set())
  const url = siteUrl.trim().replace(/\/+$/, '')

  const load = useCallback(
    (path: string) => {
      setLevels((l) => ({ ...l, [path]: 'loading' }))
      listSharePointItems(url, library, path)
        .then((r) => setLevels((l) => ({ ...l, [path]: { items: r.items, truncated: r.truncated } })))
        .catch((cause) => setLevels((l) => ({ ...l, [path]: { error: message(cause, 'Could not open this folder.') } })))
    },
    [url, library],
  )

  // A different site or library starts a fresh tree.
  useEffect(() => {
    setLevels({})
    setOpen(new Set())
    if (url && library) load('')
  }, [url, library, load])

  const toggleOpen = (path: string) => {
    setOpen((o) => {
      const next = new Set(o)
      if (next.has(path)) next.delete(path)
      else next.add(path)
      return next
    })
    if (!levels[path]) load(path)
  }

  const coveredBy = (path: string) => selected.find((s) => path.startsWith(`${s}/`))
  const toggleItem = (path: string, on: boolean) => {
    if (!onSelectedChange) return
    onSelectedChange(
      on
        ? [...selected.filter((s) => !s.startsWith(`${path}/`)), path] // a folder replaces picks inside it
        : selected.filter((s) => s !== path),
    )
  }

  const renderLevel = (path: string, depth: number): React.ReactNode => {
    const level = levels[path]
    const pad = { paddingLeft: `${0.75 + depth * 1.25}rem` }
    if (!level || level === 'loading') {
      return (
        <li className="flex items-center gap-2 py-1.5 text-xs text-muted-foreground" style={pad}>
          <Loader2 className="size-3.5 animate-spin" aria-hidden />
          Loading…
        </li>
      )
    }
    if ('error' in level) {
      return (
        <li className="flex flex-wrap items-center gap-2 py-1.5 text-xs text-destructive" style={pad}>
          {level.error}
          <Button type="button" size="xs" variant="outline" onClick={() => load(path)}>
            <RefreshCw aria-hidden />
            Retry
          </Button>
        </li>
      )
    }
    if (level.items.length === 0) {
      return (
        <li className="py-1.5 text-xs text-muted-foreground" style={pad}>
          Empty folder
        </li>
      )
    }
    return (
      <>
        {level.items.map((e) => {
          const isFolder = e.kind === 'folder'
          const expanded = open.has(e.path)
          const covered = mode === 'items' ? coveredBy(e.path) : undefined
          const checked = Boolean(covered) || selected.includes(e.path)
          const chosen = mode === 'folder' && folder === e.path
          // The destination side picks folders only.
          if (mode === 'folder' && !isFolder) return null
          const Icon = isFolder ? (expanded ? FolderOpen : Folder) : File
          return (
            <Fragment key={e.path}>
              <li
                className={cn(
                  'flex items-center gap-2 py-1 pr-3 text-sm transition-colors hover:bg-muted/60',
                  (chosen || (checked && !covered)) && 'bg-primary/8',
                )}
                style={pad}
                data-testid="tree-row"
                data-path={e.path}
              >
                {isFolder ? (
                  <button
                    type="button"
                    onClick={() => toggleOpen(e.path)}
                    aria-label={`${expanded ? 'Close' : 'Open'} ${e.name}`}
                    aria-expanded={expanded}
                    className="flex size-5 shrink-0 items-center justify-center rounded text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
                  >
                    {expanded ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
                  </button>
                ) : (
                  <span className="w-5 shrink-0" aria-hidden />
                )}
                {mode === 'items' && (
                  <Checkbox
                    checked={checked}
                    disabled={Boolean(covered)}
                    onCheckedChange={(on) => toggleItem(e.path, Boolean(on))}
                    aria-label={covered ? `${e.name} (included with ${covered})` : `Migrate ${e.name}`}
                  />
                )}
                <button
                  type="button"
                  onClick={() =>
                    mode === 'folder' ? onFolderChange?.(e.path) : isFolder ? toggleOpen(e.path) : toggleItem(e.path, !checked)
                  }
                  disabled={mode === 'items' && !isFolder && Boolean(covered)}
                  aria-pressed={mode === 'folder' ? chosen : undefined}
                  className="flex min-w-0 flex-1 items-center gap-2 rounded text-left focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
                >
                  <Icon className={cn('size-4 shrink-0', isFolder ? 'text-warning' : 'text-muted-foreground')} aria-hidden />
                  <span className={cn('truncate', chosen && 'font-medium text-primary')}>{e.name}</span>
                </button>
                <span className="hidden shrink-0 text-xs text-muted-foreground sm:inline">
                  {isFolder
                    ? e.childCount != null
                      ? `${e.childCount} item${e.childCount === 1 ? '' : 's'}`
                      : ''
                    : size(e.size)}
                </span>
              </li>
              {isFolder && expanded && renderLevel(e.path, depth + 1)}
            </Fragment>
          )
        })}
        {level.truncated && (
          <li className="py-1.5 text-xs text-muted-foreground" style={pad}>
            This folder has more items than can be listed here. Tick the folder itself to migrate all of it.
          </li>
        )}
      </>
    )
  }

  return (
    <div className="flex flex-col gap-2" data-testid={testId}>
      <div className="max-h-80 overflow-y-auto rounded-md border border-input bg-background">
        <ul className="py-1">
          {mode === 'folder' && (
            <li
              className={cn('flex items-center gap-2 px-3 py-1 text-sm hover:bg-muted/60', folder === '' && 'bg-primary/8')}
              data-testid="tree-row"
              data-path=""
            >
              <button
                type="button"
                onClick={() => onFolderChange?.('')}
                aria-pressed={folder === ''}
                className="flex min-w-0 flex-1 items-center gap-2 rounded text-left focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
              >
                <Library className="size-4 shrink-0 text-primary" aria-hidden />
                <span className={cn('truncate', folder === '' && 'font-medium text-primary')}>
                  {library} (library root)
                </span>
              </button>
            </li>
          )}
          {renderLevel('', mode === 'folder' ? 1 : 0)}
        </ul>
      </div>

      {mode === 'items' && (
        <div className="flex flex-col gap-1.5 text-xs" data-testid="picked-items">
          {selected.length === 0 ? (
            <span className="text-muted-foreground">
              Nothing ticked: the whole <span className="font-medium text-foreground">{library}</span> library is
              migrated.
            </span>
          ) : (
            <>
              <span className="flex items-center justify-between gap-2 text-muted-foreground">
                <span>
                  <span className="font-medium text-foreground">{selected.length}</span>{' '}
                  {selected.length === 1 ? 'item' : 'items'} to migrate, each with everything inside it
                </span>
                <Button type="button" size="xs" variant="ghost" onClick={() => onSelectedChange?.([])}>
                  Clear
                </Button>
              </span>
              <span className="flex flex-wrap gap-1.5">
                {selected.map((p) => (
                  <span
                    key={p}
                    className="inline-flex max-w-full items-center gap-1 rounded-md border border-border bg-muted/50 py-0.5 pr-1 pl-2"
                    title={p}
                  >
                    <span className="truncate">{p}</span>
                    <button
                      type="button"
                      onClick={() => onSelectedChange?.(selected.filter((s) => s !== p))}
                      aria-label={`Remove ${p}`}
                      className="rounded text-muted-foreground hover:text-foreground"
                    >
                      <X className="size-3.5" aria-hidden />
                    </button>
                  </span>
                ))}
              </span>
            </>
          )}
        </div>
      )}
    </div>
  )
}

export { isSiteUrl }
