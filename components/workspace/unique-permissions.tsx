'use client'

/**
 * Where a workspace's permissions break inheritance, and how.
 *
 * A scan (`/workspaces/{id}/permission-scan`) lists every library, folder and
 * file with its own permissions. To keep it compact, the tree shows only the
 * paths that lead to one. Folders on the way are muted, and each unique item
 * carries a one-line summary of what it changes (+2 added, 1 removed).
 * Selecting an item opens a side sheet with:
 * - the difference from what it would otherwise inherit;
 * - everyone with access there.
 * Any group in the sheet opens its members.
 */

import { useCallback, useEffect, useMemo, useState } from 'react'
import { ChevronRight, ExternalLink, Loader2, ShieldAlert } from 'lucide-react'

import { cn } from '@/lib/utils'
import { ConceptIcon } from '@/lib/icons'
import { ApiError, getPermissionScan, startPermissionScan } from '@/lib/api/client'
import type {
  GrantChange,
  PermissionGrant,
  PermissionScan,
  PermissionScanSummary,
  UniqueScope,
} from '@/lib/api/types'
import { ToneBadge, type Tone } from '@/components/shared/status'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { GroupTree } from '@/components/shared/workspace-access/group-tree'
import { displayText } from '@/lib/branding'

const POLL_MS = 3000

function message(cause: unknown, fallback: string) {
  return cause instanceof ApiError ? cause.message : fallback
}

export function formatScanTime(iso: string | null) {
  if (!iso) return ''
  return new Date(iso).toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
}

// --- tree ---------------------------------------------------------------------

interface TreeNode {
  name: string
  /** `library/path`, unique across libraries. */
  id: string
  kind: 'library' | 'folder' | 'file'
  scope?: UniqueScope
  children: TreeNode[]
  /** Unique items at or below this node. */
  count: number
}

/** Libraries blue, folders amber (filled, as in Explorer), files blue. */
const NODE_TINT: Record<TreeNode['kind'], string> = {
  library: 'text-primary',
  folder: 'fill-warning/25 text-warning',
  file: 'text-primary',
}

function buildTree(scopes: UniqueScope[]): TreeNode[] {
  const libraries = new Map<string, TreeNode>()
  for (const scope of scopes) {
    let lib = libraries.get(scope.library)
    if (!lib) {
      lib = { name: scope.library, id: scope.library, kind: 'library', children: [], count: 0 }
      libraries.set(scope.library, lib)
    }
    lib.count += 1
    if (!scope.path) {
      lib.scope = scope
      continue
    }
    const parts = scope.path.split('/')
    let node = lib
    parts.forEach((part, i) => {
      const id = `${scope.library}/${parts.slice(0, i + 1).join('/')}`
      let child = node.children.find((c) => c.id === id)
      if (!child) {
        const last = i === parts.length - 1
        child = { name: part, id, kind: last ? scope.kind : 'folder', children: [], count: 0 }
        node.children.push(child)
      }
      child.count += 1
      if (i === parts.length - 1) child.scope = scope
      node = child
    })
  }
  const sort = (nodes: TreeNode[]) => {
    nodes.sort((a, b) => Number(a.kind === 'file') - Number(b.kind === 'file') || a.name.localeCompare(b.name))
    nodes.forEach((n) => sort(n.children))
    return nodes
  }
  return sort([...libraries.values()])
}

function changeSummary(changes: GrantChange[]) {
  const count = (kind: GrantChange['change']) => changes.filter((c) => c.change === kind).length
  const parts = [
    count('added') && `${count('added')} added`,
    count('removed') && `${count('removed')} removed`,
    count('changed') && `${count('changed')} changed`,
  ].filter(Boolean)
  return parts.length ? parts.join(' · ') : 'Same people, own permissions'
}

function TreeRow({
  node,
  depth,
  expanded,
  onToggle,
  selectedId,
  onSelect,
}: {
  node: TreeNode
  depth: number
  expanded: Set<string>
  onToggle: (id: string) => void
  selectedId: string | null
  onSelect: (scope: UniqueScope, id: string) => void
}) {
  const open = expanded.has(node.id)
  const Icon = ConceptIcon[node.kind]
  const hasChildren = node.children.length > 0
  const unique = !!node.scope
  return (
    <li>
      <div
        className={cn(
          'flex items-center gap-1.5 rounded-md py-1 pr-2 text-sm',
          selectedId === node.id ? 'bg-muted' : unique && 'hover:bg-muted/60',
        )}
        style={{ paddingLeft: `${depth * 1.25 + 0.25}rem` }}
      >
        <button
          type="button"
          className={cn('flex size-5 shrink-0 items-center justify-center rounded text-muted-foreground', !hasChildren && 'invisible')}
          onClick={() => onToggle(node.id)}
          aria-label={open ? `Collapse ${node.name}` : `Expand ${node.name}`}
          aria-expanded={open}
        >
          <ChevronRight className={cn('size-3.5 transition-transform', open && 'rotate-90')} aria-hidden />
        </button>
        <button
          type="button"
          disabled={!unique}
          onClick={() => node.scope && onSelect(node.scope, node.id)}
          className={cn(
            'flex min-w-0 flex-1 items-center gap-2 text-left',
            unique ? 'text-foreground' : 'cursor-default text-muted-foreground',
          )}
        >
          <Icon className={cn('size-4 shrink-0', NODE_TINT[node.kind])} aria-hidden />
          <span className="truncate">{node.name}</span>
          {unique && (
            <span className="ml-auto flex shrink-0 items-center gap-2">
              <span className="hidden text-xs text-muted-foreground sm:inline">{changeSummary(node.scope!.changes)}</span>
              <ToneBadge tone="warning">Unique</ToneBadge>
            </span>
          )}
          {!unique && !open && node.count > 0 && (
            <span className="ml-auto shrink-0 text-xs text-muted-foreground">{node.count} inside</span>
          )}
        </button>
      </div>
      {hasChildren && open && (
        <ul>
          {node.children.map((c) => (
            <TreeRow
              key={c.id}
              node={c}
              depth={depth + 1}
              expanded={expanded}
              onToggle={onToggle}
              selectedId={selectedId}
              onSelect={onSelect}
            />
          ))}
        </ul>
      )}
    </li>
  )
}

// --- detail -------------------------------------------------------------------

const CHANGE_VIEW: Record<GrantChange['change'], { tone: Tone; label: string }> = {
  added: { tone: 'warning', label: 'Added' },
  removed: { tone: 'neutral', label: 'Removed' },
  changed: { tone: 'info', label: 'Changed' },
}

/** A grant's name; a group's name expands its membership in place, under the row (Part 6, addendum A). */
function GrantName({ grant, open, onToggle }: { grant: PermissionGrant; open: boolean; onToggle: () => void }) {
  if (grant.groupRef) {
    return (
      <button
        type="button"
        className="flex items-center gap-1 truncate text-left font-medium text-foreground hover:underline"
        aria-expanded={open}
        aria-label={`${open ? 'Hide' : 'Show'} who is in ${grant.displayName}`}
        onClick={onToggle}
        data-testid="grant-group-toggle"
      >
        <ChevronRight className={open ? 'size-3.5 shrink-0 rotate-90' : 'size-3.5 shrink-0'} aria-hidden />
        {grant.displayName}
      </button>
    )
  }
  return <span className="truncate font-medium text-foreground">{grant.displayName}</span>
}

function ScopeSheet({
  workspaceId,
  scope,
  onClose,
}: {
  workspaceId: string
  scope: UniqueScope | null
  onClose: () => void
}) {
  const Icon = scope ? ConceptIcon[scope.kind] : null
  /** Groups expanded in place, by list and grant key. */
  const [openGroups, setOpenGroups] = useState<Set<string>>(() => new Set())
  const toggle = (key: string) =>
    setOpenGroups((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  return (
    <Sheet open={scope !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent side="right" className="w-full gap-0 sm:max-w-lg" aria-label="Permissions for this item">
        {scope && (
          <>
            <SheetHeader className="border-b border-border pr-12">
              <SheetTitle className="flex items-center gap-2">
                {Icon && <Icon className="size-4 shrink-0" aria-hidden />}
                <span className="truncate">{scope.path.split('/').pop() || scope.library}</span>
              </SheetTitle>
              <SheetDescription className="break-words">
                {scope.library}
                {scope.path && ` / ${scope.path.split('/').join(' / ')}`}
              </SheetDescription>
              <a
                href={scope.url}
                target="_blank"
                rel="noreferrer"
                className="mt-1 inline-flex w-fit items-center gap-1 text-xs text-primary hover:underline"
              >
                Open in SharePoint
                <ExternalLink className="size-3.5" aria-hidden />
              </a>
            </SheetHeader>

            <div className="flex flex-1 flex-col gap-5 overflow-y-auto px-4 py-4">
              <section className="flex flex-col gap-2">
                <h4 className="text-sm font-medium text-foreground">What’s different</h4>
                <p className="text-xs text-muted-foreground">
                  Compared with {scope.comparedWith === 'the site' ? 'the site' : scope.comparedWith}, which it would
                  otherwise inherit from.
                </p>
                {scope.changes.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    The same people have the same access, but it no longer follows the parent: a change there won’t
                    reach this {scope.kind}.
                  </p>
                ) : (
                  <ul className="divide-y divide-border rounded-lg border border-border">
                    {scope.changes.map((c) => {
                      const k = `change:${c.change}-${c.grant.key}`
                      return (
                        <li key={k} className="flex flex-col text-sm">
                          <div className="flex items-center gap-3 px-3 py-2">
                            <ToneBadge tone={CHANGE_VIEW[c.change].tone} className="w-20 shrink-0">
                              {CHANGE_VIEW[c.change].label}
                            </ToneBadge>
                            <div className="flex min-w-0 flex-1 flex-col">
                              <GrantName grant={c.grant} open={openGroups.has(k)} onToggle={() => toggle(k)} />
                              <span className="truncate text-xs text-muted-foreground">{c.grant.kind}</span>
                            </div>
                            <span className="shrink-0 text-xs text-muted-foreground">
                              {c.change === 'changed'
                                ? `${c.previousRoles.join(', ')} → ${c.grant.roles.join(', ')}`
                                : c.grant.roles.join(', ')}
                            </span>
                          </div>
                          {c.grant.groupRef && openGroups.has(k) && (
                            <div className="border-t border-border bg-muted/20">
                              <GroupTree workspaceId={workspaceId} groupRef={c.grant.groupRef} />
                            </div>
                          )}
                        </li>
                      )
                    })}
                  </ul>
                )}
              </section>

              <section className="flex flex-col gap-2">
                <h4 className="text-sm font-medium text-foreground">Everyone with access here · {scope.grants.length}</h4>
                <ul className="divide-y divide-border rounded-lg border border-border">
                  {scope.grants.map((g) => {
                    const k = `grant:${g.key}`
                    return (
                      <li key={k} className="flex flex-col text-sm">
                        <div className="flex items-center gap-3 px-3 py-2">
                          <div className="flex min-w-0 flex-1 flex-col">
                            <GrantName grant={g} open={openGroups.has(k)} onToggle={() => toggle(k)} />
                            <span className="truncate text-xs text-muted-foreground">
                              {[g.kind, g.email].filter(Boolean).join(' · ')}
                            </span>
                          </div>
                          <Badge variant="secondary">{g.roles.join(', ')}</Badge>
                        </div>
                        {g.groupRef && openGroups.has(k) && (
                          <div className="border-t border-border bg-muted/20">
                            <GroupTree workspaceId={workspaceId} groupRef={g.groupRef} />
                          </div>
                        )}
                      </li>
                    )
                  })}
                </ul>
              </section>
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  )
}

// --- panel --------------------------------------------------------------------

export function UniquePermissions({
  workspaceId,
  hasSite,
  summary,
  onSummary,
  heading,
}: {
  workspaceId: string
  hasSite: boolean
  /** Shown beside the scan button, with the scan summary moved below it. */
  heading?: React.ReactNode
  /** From the workspace list; refreshed here as scans run. */
  summary?: PermissionScanSummary
  onSummary: (summary: PermissionScanSummary) => void
}) {
  const [scan, setScan] = useState<PermissionScan | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [starting, setStarting] = useState(false)
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const [selected, setSelected] = useState<{ scope: UniqueScope; id: string } | null>(null)

  const load = useCallback(
    async (signal?: AbortSignal) => {
      try {
        const next = await getPermissionScan(workspaceId, signal)
        setScan(next)
        onSummary(next)
      } catch (cause) {
        if (signal?.aborted) return
        if (cause instanceof ApiError && cause.status === 404) setScan(null)
        else setError(message(cause, 'Could not load the permission scan.'))
      }
    },
    [workspaceId, onSummary],
  )

  // Load when the workspace changes, or when a scan finishes elsewhere ("Scan all").
  const summaryKey = summary ? `${summary.status}-${summary.finishedAt}` : 'none'
  useEffect(() => {
    const controller = new AbortController()
    setError(null)
    setLoading(true)
    load(controller.signal).finally(() => {
      if (!controller.signal.aborted) setLoading(false)
    })
    return () => controller.abort()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspaceId, summaryKey])

  const running = scan?.status === 'running'
  useEffect(() => {
    if (!running) return
    const timer = setInterval(() => void load(), POLL_MS)
    return () => clearInterval(timer)
  }, [running, load])

  const tree = useMemo(() => buildTree(scan?.scopes ?? []), [scan])

  // Open everything for a small result; only the libraries and first level for a big one.
  useEffect(() => {
    const ids = new Set<string>()
    const walk = (nodes: TreeNode[], depth: number) =>
      nodes.forEach((n) => {
        if ((scan?.scopes.length ?? 0) <= 25 || depth < 1) ids.add(n.id)
        walk(n.children, depth + 1)
      })
    walk(tree, 0)
    setExpanded(ids)
  }, [tree, scan?.scopes.length])

  async function start() {
    setStarting(true)
    setError(null)
    try {
      const next = await startPermissionScan(workspaceId)
      setScan(next)
      onSummary(next)
    } catch (cause) {
      setError(message(cause, 'Could not start the scan.'))
    } finally {
      setStarting(false)
    }
  }

  const toggle = (id: string) =>
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  const ScanIcon = ConceptIcon.scan

  const summaryLine = (
    <p className="text-[13px] text-muted-foreground">
      {!scan && !loading && 'Not scanned yet.'}
      {running && 'Scanning… this can take a few minutes on a large site.'}
      {scan?.status === 'failed' && 'The last scan failed.'}
      {scan?.status === 'complete' &&
        (scan.uniqueCount === 0
          ? `Everything inherits. ${scan.itemsScanned} items in ${scan.librariesScanned} ${scan.librariesScanned === 1 ? 'library' : 'libraries'} checked.`
          : `${scan.uniqueCount} ${scan.uniqueCount === 1 ? 'item has' : 'items have'} their own permissions, out of ${scan.itemsScanned} in ${scan.librariesScanned} ${scan.librariesScanned === 1 ? 'library' : 'libraries'}.`)}
      {scan?.finishedAt && !running && ` Scanned ${formatScanTime(scan.finishedAt)}.`}
    </p>
  )

  return (
    <div className="flex flex-col gap-3" data-testid="unique-permissions">
      <div className="flex flex-wrap items-start justify-between gap-3">
        {heading ?? summaryLine}
        <Button variant="outline" className="shadow-xs" onClick={start} disabled={!hasSite || starting || running}>
          {starting || running ? <Loader2 className="animate-spin" aria-hidden /> : <ScanIcon className="text-primary" aria-hidden />}
          {scan ? 'Scan again' : 'Scan'}
        </Button>
      </div>
      {heading && summaryLine}

      {error && (
        <Alert variant="destructive">
          <ShieldAlert aria-hidden />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      {scan?.status === 'failed' && scan.error && (
        <Alert variant="destructive">
          <ShieldAlert aria-hidden />
          <AlertDescription>{displayText(scan.error)}</AlertDescription>
        </Alert>
      )}
      {loading && !scan && <Skeleton className="h-24 w-full" />}
      {!hasSite && <p className="text-sm text-muted-foreground">This workspace has no SharePoint site yet.</p>}

      {tree.length > 0 && (
        <ul
          className="max-h-96 overflow-y-auto rounded-lg border border-border/70 bg-card p-1.5"
          aria-label="Items with their own permissions"
        >
          {tree.map((n) => (
            <TreeRow
              key={n.id}
              node={n}
              depth={0}
              expanded={expanded}
              onToggle={toggle}
              selectedId={selected?.id ?? null}
              onSelect={(scope, id) => setSelected({ scope, id })}
            />
          ))}
        </ul>
      )}
      {scan?.truncated && (
        <p className="text-xs text-muted-foreground">
          Showing the first {scan.scopes.length} of {scan.uniqueCount}, shallowest first.
        </p>
      )}

      <ScopeSheet workspaceId={workspaceId} scope={selected?.scope ?? null} onClose={() => setSelected(null)} />
    </div>
  )
}
