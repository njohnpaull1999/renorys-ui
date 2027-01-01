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
 *
 * Part 6, addendum C: everything is read from the stored inventory, a page or a tree level at a
 * time (compact figures, search, filters, paging, Excel export). Nothing here starts a scan or reads
 * Microsoft 365, and nothing here decides anyone's access. Shared by both themes (`theme`).
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import { ChevronRight, ExternalLink, FileSpreadsheet, Loader2, Search, ShieldAlert } from 'lucide-react'

import { cn } from '@/lib/utils'
import { ConceptIcon } from '@/lib/icons'
import {
  ApiError,
  exportPermissions,
  getPermissionItem,
  getPermissionItems,
  getPermissionOverview,
  getPermissionTree,
  startPermissionScan,
} from '@/lib/api/client'
import type {
  GrantChange,
  InventoryCompleteness,
  PermissionGrant,
  PermissionOverview,
  PermissionScanSummary,
  PermissionStats,
  PermissionTreeNode,
  ScopeFilters,
  ScopePage,
  UniqueScope,
} from '@/lib/api/types'
import { ToneBadge, type Tone } from '@/components/shared/status'
import { ToneBadge as ClassicToneBadge } from '@/components/classic/shared/status'
import { Input } from '@/components/ui/input'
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
//
// Loaded one level at a time from the stored inventory (Part 6, addendum C): only items with unique
// permissions and the folders leading to them. Nothing below a closed node is read.

interface TreeNode {
  name: string
  /** `library\u0000path`, unique across libraries. */
  id: string
  kind: 'library' | 'folder' | 'file' | 'list' | 'list item'
  library: string
  path: string
  unique: boolean
  hasChildren: boolean
  /** Unique items at or below this node. */
  count: number
  added: number
  removed: number
  changed: number
}

const nodeId = (library: string, path: string) => `${library}\u0000${path}`

function toNode(n: PermissionTreeNode): TreeNode {
  return { ...n, id: nodeId(n.library, n.path) }
}

/** Libraries blue, folders amber (filled, as in Explorer), files blue. */
const NODE_TINT: Record<TreeNode['kind'], string> = {
  library: 'text-primary',
  folder: 'fill-warning/25 text-warning',
  file: 'text-primary',
  list: 'text-primary',
  'list item': 'text-primary',
}

function countSummary(added: number, removed: number, changed: number) {
  const parts = [
    added && `${added} added`,
    removed && `${removed} removed`,
    changed && `${changed} changed`,
  ].filter(Boolean)
  return parts.length ? parts.join(' · ') : 'Same people, own permissions'
}

function changeSummary(changes: GrantChange[]) {
  if (linksOnly(changes)) return 'Sharing link only'
  const count = (kind: GrantChange['change']) => changes.filter((c) => c.change === kind).length
  return countSummary(count('added'), count('removed'), count('changed'))
}

/** Every difference from the parent is a sharing link: the item is unique only because a link was made. */
const linksOnly = (changes: GrantChange[]) =>
  changes.length > 0 && changes.every((c) => c.grant.kind === 'sharing link')

/** The line under a grant's name: what kind of access it is. A sharing link says it isn't an assignment. */
const kindText = (g: PermissionGrant) =>
  g.kind === 'sharing link'
    ? 'Sharing link, not an assignment to a person or group · managed in SharePoint (Manage access)'
    : [g.kind, g.email].filter(Boolean).join(' · ')

/** An external account, by its sign-in name: the same test the guest policy rules use. */
const isGuest = (g: PermissionGrant) => g.key.toLowerCase().includes('#ext#') || (g.email ?? '').toLowerCase().includes('#ext#')

const guestsFirst = (grants: PermissionGrant[]) => [...grants].sort((a, b) => Number(isGuest(b)) - Number(isGuest(a)))

/**
 * Scrolls to an element and holds it there while the panels above it load and push it down: for up to
 * five seconds, and only until the person scrolls, clicks or types. Returns how to stop.
 */
function keepInView(target: HTMLElement): () => void {
  const scroll = () => target.scrollIntoView({ block: 'start' })
  const observer = new ResizeObserver(scroll)
  for (let el = target.parentElement; el; el = el.parentElement) observer.observe(el)
  const events = ['wheel', 'touchmove', 'pointerdown', 'keydown'] as const
  const stop = () => {
    clearTimeout(timer)
    observer.disconnect()
    events.forEach((e) => window.removeEventListener(e, stop))
  }
  const timer = setTimeout(stop, 5000)
  events.forEach((e) => window.addEventListener(e, stop, { passive: true }))
  scroll()
  return stop
}

function GuestBadge() {
  return (
    <ToneBadge tone="danger" className="shrink-0">
      Guest
    </ToneBadge>
  )
}

interface Level {
  nodes: TreeNode[]
  total: number
  loading: boolean
  error?: string
}

function TreeRow({
  node,
  depth,
  theme,
  levels,
  expanded,
  onToggle,
  onMore,
  selectedId,
  onSelect,
}: {
  node: TreeNode
  depth: number
  theme: Theme
  levels: Map<string, Level>
  expanded: Set<string>
  onToggle: (node: TreeNode) => void
  onMore: (node: TreeNode) => void
  selectedId: string | null
  onSelect: (node: TreeNode) => void
}) {
  const open = expanded.has(node.id)
  const Icon = ConceptIcon[node.kind]
  const level = levels.get(node.id)
  const StateBadge = theme === 'classic' ? ClassicToneBadge : ToneBadge
  return (
    <li>
      <div
        className={cn(
          'flex items-center gap-1.5 rounded-md py-1 pr-2 text-sm',
          selectedId === node.id ? 'bg-muted' : node.unique && 'hover:bg-muted/60',
        )}
        style={{ paddingLeft: `${depth * 1.25 + 0.25}rem` }}
      >
        <button
          type="button"
          className={cn('flex size-5 shrink-0 items-center justify-center rounded text-muted-foreground', !node.hasChildren && 'invisible')}
          onClick={() => onToggle(node)}
          aria-label={open ? `Collapse ${node.name}` : `Expand ${node.name}`}
          aria-expanded={open}
        >
          <ChevronRight className={cn('size-3.5 transition-transform', open && 'rotate-90')} aria-hidden />
        </button>
        <button
          type="button"
          disabled={!node.unique}
          onClick={() => node.unique && onSelect(node)}
          className={cn(
            'flex min-w-0 flex-1 items-center gap-2 text-left',
            node.unique ? 'text-foreground' : 'cursor-default text-muted-foreground',
          )}
        >
          <Icon className={cn('size-4 shrink-0', theme === 'modern' && NODE_TINT[node.kind])} aria-hidden />
          <span className="truncate">{node.name}</span>
          {node.unique && (
            <span className="ml-auto flex shrink-0 items-center gap-2">
              <span className="hidden text-xs text-muted-foreground sm:inline">
                {countSummary(node.added, node.removed, node.changed)}
              </span>
              <StateBadge tone="warning">Unique</StateBadge>
            </span>
          )}
          {!node.unique && !open && node.count > 0 && (
            <span className="ml-auto shrink-0 text-xs text-muted-foreground">{node.count} inside</span>
          )}
        </button>
      </div>
      {node.hasChildren && open && (
        <ul>
          {level?.nodes.map((c) => (
            <TreeRow
              key={c.id}
              node={c}
              depth={depth + 1}
              theme={theme}
              levels={levels}
              expanded={expanded}
              onToggle={onToggle}
              onMore={onMore}
              selectedId={selectedId}
              onSelect={onSelect}
            />
          ))}
          <LevelFooter level={level} depth={depth + 1} onMore={() => onMore(node)} />
        </ul>
      )}
    </li>
  )
}

/** Loading, an error, or "Show more" when a level has more nodes than were read. */
function LevelFooter({ level, depth, onMore }: { level?: Level; depth: number; onMore: () => void }) {
  const pad = { paddingLeft: `${depth * 1.25 + 1.75}rem` }
  if (!level || (level.loading && level.nodes.length === 0))
    return (
      <li className="py-1 text-xs text-muted-foreground" style={pad} data-testid="tree-loading">
        Loading…
      </li>
    )
  if (level.error)
    return (
      <li className="py-1 text-xs text-destructive" style={pad}>
        {level.error}
      </li>
    )
  if (level.nodes.length < level.total)
    return (
      <li style={pad}>
        <Button variant="link" size="sm" className="h-auto px-0 text-xs" onClick={onMore} disabled={level.loading}>
          Show more ({level.nodes.length} of {level.total})
        </Button>
      </li>
    )
  return null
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
                {linksOnly(scope.changes) && (
                  <p className="text-xs text-muted-foreground" data-testid="links-only-note">
                    Only sharing links differ: SharePoint stopped this {scope.kind} inheriting when the link was made.
                    Nobody has been given a permission here directly.
                  </p>
                )}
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
                              <span className="truncate text-xs text-muted-foreground">{kindText(c.grant)}</span>
                            </div>
                            <span className="shrink-0 text-xs text-muted-foreground">
                              {c.change === 'changed'
                                ? `${c.previousRoles.join(', ')} → ${c.grant.roles.join(', ')}`
                                : c.grant.roles.join(', ')}
                            </span>
                          </div>
                          {c.grant.groupRef && openGroups.has(k) && (
                            <div className="border-t border-border bg-muted/20">
                              <GroupTree workspaceId={workspaceId} groupRef={c.grant.groupRef} ownersOpen />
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
                  {guestsFirst(scope.grants).map((g) => {
                    const k = `grant:${g.key}`
                    return (
                      <li key={k} className="flex flex-col text-sm">
                        <div className="flex items-center gap-3 px-3 py-2">
                          <div className="flex min-w-0 flex-1 flex-col">
                            <GrantName grant={g} open={openGroups.has(k)} onToggle={() => toggle(k)} />
                            <span className="truncate text-xs text-muted-foreground">{kindText(g)}</span>
                          </div>
                          {isGuest(g) && <GuestBadge />}
                          <Badge variant="secondary">{g.roles.join(', ')}</Badge>
                        </div>
                        {g.groupRef && openGroups.has(k) && (
                          <div className="border-t border-border bg-muted/20">
                            <GroupTree workspaceId={workspaceId} groupRef={g.groupRef} ownersOpen />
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

// --- granted directly on the site -------------------------------------------------

/**
 * Three different things, kept apart (Unique permissions reliability, 27 Dec 2026):
 * - permissions granted directly on the site, other than its own Owners, Members and Visitors groups (here);
 * - unique permissions on libraries, folders, files and list items (the list below);
 * - group membership changes, which change who is in a group, not any permission (open a group to see them).
 */
function DirectSiteGrants({ overview }: { overview: PermissionOverview }) {
  const grants = overview.directSiteGrants
  if (grants === undefined) return null // an older service that doesn't report it
  return (
    <section className="flex flex-col gap-2" data-testid="direct-site-grants">
      <h4 className="text-sm font-medium text-foreground">
        Granted directly on the site{grants ? ` · ${grants.length}` : ''}
      </h4>
      {grants === null ? (
        <p className="text-xs text-muted-foreground">
          Not determined by this scan. Scan again to see who is granted directly on the site.
        </p>
      ) : grants.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          None: access to the site comes only through its Owners, Members and Visitors groups.
        </p>
      ) : (
        <ul className="divide-y divide-border rounded-lg border border-border">
          {guestsFirst(grants).map((g) => (
            <li key={g.key} className="flex items-center gap-3 px-3 py-2 text-sm">
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-foreground">{g.displayName}</span>
                <span className="truncate text-xs text-muted-foreground">{kindText(g)}</span>
              </div>
              {isGuest(g) && <GuestBadge />}
              <Badge variant="secondary">{g.roles.join(', ')}</Badge>
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs text-muted-foreground">
        Adding or removing people in a Microsoft 365 or SharePoint group changes who is in that group, not the site&rsquo;s
        permissions, so it isn&rsquo;t listed here or as a unique permission. Open a group to see its members.
      </p>
    </section>
  )
}

// --- panel --------------------------------------------------------------------

export type Theme = 'modern' | 'classic'

const PAGE = 50
const ROOT = '\u0000root'

const KIND_OPTIONS: [ScopeFilters['kind'] | '', string][] = [
  ['', 'All items'],
  ['library', 'Libraries'],
  ['folder', 'Folders'],
  ['file', 'Files'],
  ['list', 'Lists'],
  ['list item', 'List items'],
]
const CHANGE_OPTIONS: [ScopeFilters['change'] | '', string][] = [
  ['', 'Any change'],
  ['added', 'People added'],
  ['removed', 'People removed'],
  ['changed', 'Access changed'],
  ['none', 'Same people'],
]
const PRINCIPAL_OPTIONS: [ScopeFilters['principal'] | '', string][] = [
  ['', 'Anyone'],
  ['user', 'People'],
  ['security group', 'Security groups'],
  ['Microsoft 365 group', 'Microsoft 365 groups'],
  ['SharePoint group', 'SharePoint groups'],
  ['sharing link', 'Sharing links'],
  ['guest', 'Guests'],
  ['everyone', 'Everyone'],
]

const SELECT_CLASS =
  'h-8 rounded-md border border-input bg-background px-2 text-sm text-foreground shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'

function formatAge(seconds: number | null) {
  if (seconds === null) return ''
  if (seconds < 90) return 'just now'
  const minutes = Math.round(seconds / 60)
  if (minutes < 90) return `${minutes} minutes ago`
  const hours = Math.round(minutes / 60)
  if (hours < 36) return `${hours} hours ago`
  const days = Math.round(hours / 24)
  return `${days} days ago`
}

const COMPLETENESS: Record<InventoryCompleteness, { tone: Exclude<Tone, 'governance'>; label: string }> = {
  complete: { tone: 'success', label: 'Complete' },
  partial: { tone: 'warning', label: 'Partial' },
  running: { tone: 'info', label: 'Scanning' },
  failed: { tone: 'danger', label: 'Last scan failed' },
  'not scanned': { tone: 'neutral', label: 'Not scanned' },
}

/** Compact figures over the stored inventory; nothing here reads Microsoft 365. */
function StatsStrip({ stats }: { stats: PermissionStats }) {
  const chips: [string, number][] = [
    ['Unique items', stats.uniqueTotal],
    ['Libraries', stats.libraries],
    ['Folders', stats.folders],
    ['Files', stats.files],
    ['People added', stats.withAdded],
    ['People removed', stats.withRemoved],
    ['Access changed', stats.withChanged],
    ['Groups', stats.groups],
    ['Guests', stats.guests],
    ['Everyone', stats.everyone],
  ]
  return (
    <dl className="flex flex-wrap gap-2" data-testid="permission-stats">
      {chips.map(([label, value]) => (
        <div key={label} className="flex items-baseline gap-1.5 rounded-md border border-border bg-muted/30 px-2 py-1">
          <dd className="text-sm font-medium tabular-nums text-foreground">{value.toLocaleString('en-GB')}</dd>
          <dt className="text-xs text-muted-foreground">{label}</dt>
        </div>
      ))}
    </dl>
  )
}

/** One matching item in the searched list; opens the same side sheet as the tree. */
function ResultRow({ scope, theme, showGuests, selected, onSelect }: {
  scope: UniqueScope
  theme: Theme
  /** Name the guests with access, and what they can do. */
  showGuests: boolean
  selected: boolean
  onSelect: () => void
}) {
  const Icon = ConceptIcon[scope.kind]
  const guests = showGuests ? scope.grants.filter(isGuest) : []
  return (
    <li>
      <button
        type="button"
        onClick={onSelect}
        className={cn(
          'flex w-full min-w-0 items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm',
          selected ? 'bg-muted' : 'hover:bg-muted/60',
        )}
      >
        <Icon className={cn('size-4 shrink-0', theme === 'modern' && NODE_TINT[scope.kind])} aria-hidden />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-foreground">{scope.path.split('/').pop() || scope.library}</span>
          <span className="truncate text-xs text-muted-foreground">
            {scope.library}
            {scope.path && ` / ${scope.path.split('/').slice(0, -1).join(' / ')}`}
          </span>
          {guests.map((g) => (
            <span key={g.key} className="mt-1 flex min-w-0 items-center gap-2 text-xs" data-testid="guest-on-item">
              <GuestBadge />
              <span className="truncate text-foreground">
                {g.displayName} · {g.roles.join(', ')}
              </span>
            </span>
          ))}
        </span>
        <span className="hidden shrink-0 text-xs text-muted-foreground sm:inline">{changeSummary(scope.changes)}</span>
      </button>
    </li>
  )
}

export function UniquePermissions({
  workspaceId,
  hasSite,
  summary,
  onSummary,
  heading,
  theme = 'modern',
  focusGuests = 0,
}: {
  workspaceId: string
  hasSite: boolean
  /** Shown beside the scan button, with the scan summary moved below it. */
  heading?: React.ReactNode
  /** From the workspace list; refreshed here as scans run. */
  summary?: PermissionScanSummary
  onSummary: (summary: PermissionScanSummary) => void
  theme?: Theme
  /** Raised each time a guest violation asks to be reviewed: shows only what guests can reach. */
  focusGuests?: number
}) {
  const [overview, setOverview] = useState<PermissionOverview | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [starting, setStarting] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [selected, setSelected] = useState<{ scope: UniqueScope; id: string } | null>(null)
  const [opening, setOpening] = useState<string | null>(null)

  // Tree: one level per expanded node, read when it is opened.
  const [levels, setLevels] = useState<Map<string, Level>>(() => new Map())
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set())

  // Search and filters: a server-paged list.
  const [query, setQuery] = useState('')
  const [q, setQ] = useState('')
  const [kind, setKind] = useState<ScopeFilters['kind'] | ''>('')
  const [change, setChange] = useState<ScopeFilters['change'] | ''>('')
  const [principal, setPrincipal] = useState<ScopeFilters['principal'] | ''>('')
  const [view, setView] = useState<'tree' | 'list'>('tree')
  const [offset, setOffset] = useState(0)
  const [page, setPage] = useState<ScopePage | null>(null)
  const [pageLoading, setPageLoading] = useState(false)

  const scan = overview?.scan ?? null
  const running = scan?.status === 'running'
  const filtered = Boolean(q || kind || change || principal)
  const listing = view === 'list' || filtered
  const hasItems = (overview?.stats.uniqueTotal ?? 0) > 0 && (overview?.stats.detailed ?? 0) > 0

  const load = useCallback(
    async (signal?: AbortSignal) => {
      try {
        const next = await getPermissionOverview(workspaceId, signal)
        setOverview(next)
        if (next.scan) onSummary(next.scan)
      } catch (cause) {
        if (signal?.aborted) return
        if (cause instanceof ApiError && cause.status === 404) setOverview(null)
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

  useEffect(() => {
    if (!running) return
    const timer = setInterval(() => void load(), POLL_MS)
    return () => clearInterval(timer)
  }, [running, load])

  // New results (or another workspace): forget what was read and read the libraries again.
  const resultsKey = `${workspaceId}|${overview?.lastCompleteAt ?? ''}|${overview?.stats.detailed ?? 0}`
  const readLevel = useCallback(
    async (id: string, library: string | null, parent: string, from: number) => {
      setLevels((prev) => {
        const next = new Map(prev)
        const was = prev.get(id)
        next.set(id, { nodes: from ? (was?.nodes ?? []) : [], total: was?.total ?? 0, loading: true })
        return next
      })
      try {
        const got = await getPermissionTree(workspaceId, library, parent, from)
        setLevels((prev) => {
          const next = new Map(prev)
          const was = from ? (prev.get(id)?.nodes ?? []) : []
          next.set(id, { nodes: [...was, ...got.nodes.map(toNode)], total: got.total, loading: false })
          return next
        })
        return got
      } catch (cause) {
        setLevels((prev) => {
          const next = new Map(prev)
          next.set(id, { nodes: prev.get(id)?.nodes ?? [], total: 0, loading: false, error: message(cause, 'Could not load this level.') })
          return next
        })
        return null
      }
    },
    [workspaceId],
  )

  useEffect(() => {
    setLevels(new Map())
    setExpanded(new Set())
    if (!hasItems) return
    // The libraries, and the first one opened when there is only one.
    void readLevel(ROOT, null, '', 0).then((got) => {
      if (got && got.nodes.length === 1 && got.nodes[0].hasChildren) {
        const only = toNode(got.nodes[0])
        setExpanded(new Set([only.id]))
        void readLevel(only.id, only.library, '', 0)
      }
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resultsKey, hasItems])

  // Debounce the search box.
  useEffect(() => {
    const timer = setTimeout(() => setQ(query.trim()), 300)
    return () => clearTimeout(timer)
  }, [query])
  useEffect(() => setOffset(0), [q, kind, change, principal, view])

  useEffect(() => {
    if (!listing || !hasItems) {
      setPage(null)
      return
    }
    const controller = new AbortController()
    setPageLoading(true)
    const filters: ScopeFilters = {
      q: q || undefined,
      kind: kind || undefined,
      change: change || undefined,
      principal: principal || undefined,
    }
    getPermissionItems(workspaceId, filters, offset, PAGE, controller.signal)
      .then(setPage)
      .catch((cause) => {
        if (!controller.signal.aborted) setError(message(cause, 'Could not search the permissions.'))
      })
      .finally(() => {
        if (!controller.signal.aborted) setPageLoading(false)
      })
    return () => controller.abort()
  }, [workspaceId, listing, hasItems, q, kind, change, principal, offset, resultsKey])

  // Review access on a guest violation: once the scan is read, only the items a guest can reach. A
  // violation about sharing settings alone has no guest to show, so the whole list stays.
  const panel = useRef<HTMLDivElement>(null)
  const guestAnchor = useRef<HTMLDivElement>(null)
  const filterBar = useRef<HTMLDivElement>(null)
  const [scrollTo, setScrollTo] = useState<{ to: 'site' | 'items' | 'panel' } | null>(null)
  const focused = useRef(0)
  const itemGuests = (overview?.stats.guests ?? 0) > 0
  const siteGuests = (overview?.directSiteGrants ?? []).some(isGuest)
  useEffect(() => {
    if (!overview || focused.current === focusGuests) return
    focused.current = focusGuests
    if (!focusGuests) return
    if (itemGuests) {
      setQuery('')
      setQ('')
      setKind('')
      setChange('')
      setPrincipal('guest')
    }
    setScrollTo({ to: siteGuests ? 'site' : itemGuests ? 'items' : 'panel' })
  }, [focusGuests, overview, itemGuests, siteGuests])
  useEffect(() => {
    if (!scrollTo) return
    const target = { site: guestAnchor, items: filterBar, panel }[scrollTo.to].current
    return target ? keepInView(target) : undefined
  }, [scrollTo])

  async function start() {
    setStarting(true)
    setError(null)
    try {
      const next = await startPermissionScan(workspaceId)
      onSummary(next)
      await load()
    } catch (cause) {
      setError(message(cause, 'Could not start the scan.'))
    } finally {
      setStarting(false)
    }
  }

  async function exportWorkbook() {
    setExporting(true)
    setError(null)
    try {
      await exportPermissions(workspaceId)
    } catch (cause) {
      setError(message(cause, 'Could not export the permissions.'))
    } finally {
      setExporting(false)
    }
  }

  function toggle(node: TreeNode) {
    const open = expanded.has(node.id)
    setExpanded((prev) => {
      const next = new Set(prev)
      if (open) next.delete(node.id)
      else next.add(node.id)
      return next
    })
    if (!open && !levels.has(node.id)) void readLevel(node.id, node.library, node.kind === 'library' ? '' : node.path, 0)
  }

  function more(node: TreeNode | null) {
    const id = node ? node.id : ROOT
    const have = levels.get(id)?.nodes.length ?? 0
    if (node) void readLevel(id, node.library, node.kind === 'library' ? '' : node.path, have)
    else void readLevel(ROOT, null, '', have)
  }

  async function open(library: string, path: string) {
    const id = nodeId(library, path)
    setOpening(id)
    setError(null)
    try {
      const scope = await getPermissionItem(workspaceId, library, path)
      setSelected({ scope, id })
    } catch (cause) {
      setError(message(cause, 'Could not load the permissions for this item.'))
    } finally {
      setOpening(null)
    }
  }

  const ScanIcon = ConceptIcon.scan
  const classic = theme === 'classic'
  const StateBadge = classic ? ClassicToneBadge : ToneBadge
  const stats = overview?.stats
  const state = overview ? COMPLETENESS[overview.completeness] : null

  const summaryLine = (
    <p className={classic ? 'text-sm text-muted-foreground' : 'text-[13px] text-muted-foreground'}>
      {!scan && !loading && 'Not scanned yet.'}
      {running && 'Scanning… this can take a few minutes on a large site.'}
      {scan?.status === 'failed' && (overview?.lastCompleteAt ? 'The last scan failed; showing the results of the one before.' : 'The last scan failed.')}
      {scan?.status === 'complete' &&
        (scan.uniqueCount === 0
          ? `Everything inherits. ${scan.itemsScanned} items in ${scan.librariesScanned} ${scan.librariesScanned === 1 ? 'list or library' : 'lists and libraries'} checked.`
          : `${scan.uniqueCount} ${scan.uniqueCount === 1 ? 'item has' : 'items have'} their own permissions, out of ${scan.itemsScanned} in ${scan.librariesScanned} ${scan.librariesScanned === 1 ? 'list or library' : 'lists and libraries'}.`)}
      {scan?.finishedAt && !running && ` Scanned ${formatScanTime(scan.finishedAt)}.`}
    </p>
  )

  const rootLevel = levels.get(ROOT)
  const pages = page ? Math.max(1, Math.ceil(page.total / PAGE)) : 1

  return (
    <div ref={panel} className="flex scroll-mt-4 flex-col gap-3" data-testid="unique-permissions">
      <div className={cn('flex flex-wrap justify-between gap-3', classic ? 'items-center gap-2' : 'items-start')}>
        {heading ?? summaryLine}
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            size={classic ? 'sm' : 'default'}
            className={classic ? undefined : 'shadow-xs'}
            onClick={exportWorkbook}
            disabled={!hasItems || exporting}
            title="Download the stored results as an Excel workbook. This starts no scan."
          >
            {exporting ? <Loader2 className="animate-spin" aria-hidden /> : <FileSpreadsheet className={classic ? undefined : 'text-primary'} aria-hidden />}
            Export to Excel
          </Button>
          <Button
            variant="outline"
            size={classic ? 'sm' : 'default'}
            className={classic ? undefined : 'shadow-xs'}
            onClick={start}
            disabled={!hasSite || starting || running}
          >
            {starting || running ? (
              <Loader2 className="animate-spin" aria-hidden />
            ) : (
              <ScanIcon className={classic ? undefined : 'text-primary'} aria-hidden />
            )}
            {scan ? 'Scan again' : 'Scan'}
          </Button>
        </div>
      </div>
      {heading && summaryLine}

      {overview && state && overview.completeness !== 'not scanned' && (
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground" data-testid="inventory-freshness">
          <StateBadge tone={state.tone}>{state.label}</StateBadge>
          {overview.lastCompleteAt ? (
            <span>
              Last successful scan {formatScanTime(overview.lastCompleteAt)} ({formatAge(overview.ageSeconds)}).
            </span>
          ) : (
            <span>No scan has completed yet.</span>
          )}
          {overview.completeness === 'partial' && stats && (
            <span>
              Details are held for {stats.detailed.toLocaleString('en-GB')} of {stats.uniqueTotal.toLocaleString('en-GB')}; the
              counts are exact.
            </span>
          )}
          <span>Reporting only: access is always checked live.</span>
        </div>
      )}

      {stats && stats.uniqueTotal > 0 && <StatsStrip stats={stats} />}

      <div ref={guestAnchor} className="scroll-mt-4 empty:hidden">
        {overview && overview.completeness !== 'not scanned' && <DirectSiteGrants overview={overview} />}
      </div>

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
      {loading && !overview && <Skeleton className="h-24 w-full" />}
      {!hasSite && <p className="text-sm text-muted-foreground">This workspace has no SharePoint site yet.</p>}

      {hasItems && (
        <div ref={filterBar} className="flex scroll-mt-4 flex-wrap items-center gap-2" data-testid="permission-filters">
          <div className="relative min-w-48 flex-1">
            <Search className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search items, people or groups"
              aria-label="Search unique permissions"
              className="h-8 pl-7"
            />
          </div>
          <select aria-label="Item type" className={SELECT_CLASS} value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}>
            {KIND_OPTIONS.map(([v, l]) => (
              <option key={l} value={v}>{l}</option>
            ))}
          </select>
          <select aria-label="Change" className={SELECT_CLASS} value={change} onChange={(e) => setChange(e.target.value as typeof change)}>
            {CHANGE_OPTIONS.map(([v, l]) => (
              <option key={l} value={v}>{l}</option>
            ))}
          </select>
          <select aria-label="Who has access" className={SELECT_CLASS} value={principal} onChange={(e) => setPrincipal(e.target.value as typeof principal)}>
            {PRINCIPAL_OPTIONS.map(([v, l]) => (
              <option key={l} value={v}>{l}</option>
            ))}
          </select>
          {!filtered && (
            <div className="flex rounded-md border border-border p-0.5" role="group" aria-label="View">
              {(['tree', 'list'] as const).map((v) => (
                <Button
                  key={v}
                  variant={view === v ? 'secondary' : 'ghost'}
                  size="sm"
                  className="h-7 px-2 text-xs"
                  aria-pressed={view === v}
                  onClick={() => setView(v)}
                >
                  {v === 'tree' ? 'Folders' : 'List'}
                </Button>
              ))}
            </div>
          )}
        </div>
      )}

      {hasItems && !listing && (
        <ul
          className={classic ? 'max-h-96 overflow-y-auto rounded-lg border border-border p-1' : 'max-h-96 overflow-y-auto rounded-lg border border-border/70 bg-card p-1.5'}
          aria-label="Items with their own permissions"
          aria-busy={Boolean(opening)}
        >
          {rootLevel?.nodes.map((n) => (
            <TreeRow
              key={n.id}
              node={n}
              depth={0}
              theme={theme}
              levels={levels}
              expanded={expanded}
              onToggle={toggle}
              onMore={more}
              selectedId={selected?.id ?? opening}
              onSelect={(node) => void open(node.library, node.path)}
            />
          ))}
          <LevelFooter level={rootLevel} depth={0} onMore={() => more(null)} />
        </ul>
      )}

      {hasItems && listing && (
        <div className="flex flex-col gap-2" data-testid="permission-results">
          <ul
            className={classic ? 'max-h-96 overflow-y-auto rounded-lg border border-border p-1' : 'max-h-96 overflow-y-auto rounded-lg border border-border/70 bg-card p-1.5'}
            aria-label="Matching items"
            aria-busy={pageLoading}
          >
            {page?.items.map((s) => {
              const id = nodeId(s.library, s.path)
              return (
                <ResultRow
                  key={id}
                  scope={s}
                  theme={theme}
                  showGuests={principal === 'guest'}
                  selected={selected?.id === id}
                  onSelect={() => setSelected({ scope: s, id })}
                />
              )
            })}
            {page && page.items.length === 0 && !pageLoading && (
              <li className="px-2 py-3 text-sm text-muted-foreground">Nothing matches.</li>
            )}
            {!page && pageLoading && <li className="px-2 py-3 text-xs text-muted-foreground">Loading…</li>}
          </ul>
          {page && page.total > 0 && (
            <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
              <span>
                {(page.offset + 1).toLocaleString('en-GB')}–{(page.offset + page.items.length).toLocaleString('en-GB')} of{' '}
                {page.total.toLocaleString('en-GB')}
              </span>
              <div className="flex items-center gap-1">
                <Button variant="ghost" size="sm" disabled={offset === 0 || pageLoading} onClick={() => setOffset(Math.max(0, offset - PAGE))}>
                  Previous
                </Button>
                <span>
                  Page {Math.floor(offset / PAGE) + 1} of {pages}
                </span>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={offset + PAGE >= page.total || pageLoading}
                  onClick={() => setOffset(offset + PAGE)}
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      {scan?.truncated && stats && (
        <p className="text-xs text-muted-foreground">
          Details are held for the first {stats.detailed.toLocaleString('en-GB')} of {scan.uniqueCount.toLocaleString('en-GB')},
          shallowest first.
        </p>
      )}

      <ScopeSheet workspaceId={workspaceId} scope={selected?.scope ?? null} onClose={() => setSelected(null)} />
    </div>
  )
}
