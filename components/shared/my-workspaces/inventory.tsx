'use client'

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { ArrowUpDown, Check, ChevronDown, ChevronRight, ExternalLink, Loader2, RefreshCw, Star } from 'lucide-react'

import { cn } from '@/lib/utils'
import {
  ApiError,
} from '@/lib/api/client'
import {
  DEFAULT_WORKSPACE_SORT,
  GOVERNANCE_HINTS,
  GOVERNANCE_LABELS,
  INVENTORY_VIEWS,
  WORKSPACE_SORTS,
  WORKSPACES_REFRESHED,
  getMyInventoryCounts,
  getMySite,
  getTeamLink,
  listMyInventory,
  refreshMyWorkspaces,
  requestEnrolment,
  resolveInventoryView,
  setSiteFavourite,
  verifyMySite,
  type AccessPath,
  type GovernanceStatus,
  type InventoryDetail,
  type InventoryFilters,
  type InventoryItem,
  type InventoryTimes,
  type InventoryView,
  type PermissionStatus,
  type WorkspaceSort,
} from '@/lib/api/my-workspaces'
import { Button, buttonVariants } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { ToneBadge, type Tone } from '@/components/shared/status'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { WorkspaceTypeChip } from '@/components/shared/product-marks'

/**
 * The registered-workspace inventory as Manage Workspaces shows it (both
 * themes): the same four views and counters as My Workspaces, rows from
 * `/me/workspaces` (one page at a time), and the detail of a site RENORYS
 * doesn't manage. A RENORYS workspace opens in the existing workspace detail
 * instead, so its tabs, group dialogs and unique-permission views stay the one
 * place it is managed. There is no second list: managed, not managed and
 * enrolment pending are each row's governance status, not separate inventories.
 */

/** One of the four tabs, or one of the addresses the earlier seven tabs had (each still opens). */
export const isInventoryView = (s: string | null | undefined): boolean => resolveInventoryView(s) !== null

/** Coming back to the page reloads at most this often (the service's own data is already current). */
const REVISIT_RELOAD_MS = 30_000

/**
 * Runs `onRefresh` whenever the person presses Refresh anywhere on the page,
 * something on the page changes their workspaces (a favourite, an enrolment
 * request), or they come back to the tab after a while, so lists and counts
 * follow changes without a manual Refresh.
 */
export function useOnWorkspacesRefreshed(onRefresh: () => void) {
  const latest = useRef(onRefresh)
  useEffect(() => {
    latest.current = onRefresh
  })
  useEffect(() => {
    let last = Date.now()
    const handler = () => {
      last = Date.now()
      latest.current()
    }
    const revisit = () => {
      if (document.visibilityState === 'visible' && Date.now() - last > REVISIT_RELOAD_MS) handler()
    }
    window.addEventListener(WORKSPACES_REFRESHED, handler)
    document.addEventListener('visibilitychange', revisit)
    window.addEventListener('focus', revisit)
    return () => {
      window.removeEventListener(WORKSPACES_REFRESHED, handler)
      document.removeEventListener('visibilitychange', revisit)
      window.removeEventListener('focus', revisit)
    }
  }, [])
}

/** Tells every list and count on the page that the person's workspaces changed. */
export const workspacesChanged = () => window.dispatchEvent(new Event(WORKSPACES_REFRESHED))

export function useInventoryCounts() {
  const [counts, setCounts] = useState<Partial<Record<InventoryView, number>>>({})
  const [discoveredAt, setDiscoveredAt] = useState<string | null>(null)
  const [times, setTimes] = useState<InventoryTimes>({ refreshedAt: null, inventorySyncedAt: null, membershipCheckedAt: null })
  const [tick, setTick] = useState(0)
  useOnWorkspacesRefreshed(() => setTick((t) => t + 1))
  useEffect(() => {
    const controller = new AbortController()
    getMyInventoryCounts(controller.signal)
      .then((r) => {
        setCounts(r.counts)
        setDiscoveredAt(r.discoveredAt)
        setTimes({
          refreshedAt: r.refreshedAt ?? null,
          inventorySyncedAt: r.inventorySyncedAt ?? r.discoveredAt ?? null,
          membershipCheckedAt: r.membershipCheckedAt ?? null,
        })
      })
      .catch(() => undefined)
    return () => controller.abort()
  }, [tick])
  const refresh = useCallback(() => setTick((t) => t + 1), [])
  return { counts, discoveredAt, times, refresh }
}

const SORT_KEY = 'renorys-workspace-sort'
const SORT_CHANGED = 'renorys-workspace-sort-changed'

function readSort(): WorkspaceSort {
  try {
    const v = window.localStorage.getItem(SORT_KEY)
    return WORKSPACE_SORTS.some((s) => s.id === v) ? (v as WorkspaceSort) : DEFAULT_WORKSPACE_SORT
  } catch {
    return DEFAULT_WORKSPACE_SORT // storage blocked: the default, every visit
  }
}

function subscribeSort(onChange: () => void) {
  window.addEventListener(SORT_CHANGED, onChange)
  window.addEventListener('storage', onChange) // another tab changed it
  return () => {
    window.removeEventListener(SORT_CHANGED, onChange)
    window.removeEventListener('storage', onChange)
  }
}

/**
 * The person's workspace sort order, shared by My Workspaces and Manage Workspaces in both themes
 * and remembered in this browser between visits (a preference, not a setting). Newest first until
 * they pick another.
 */
export function useWorkspaceSort(): [WorkspaceSort, (sort: WorkspaceSort) => void] {
  const sort = useSyncExternalStore(subscribeSort, readSort, () => DEFAULT_WORKSPACE_SORT)
  const set = useCallback((next: WorkspaceSort) => {
    try {
      window.localStorage.setItem(SORT_KEY, next)
    } catch {
      // Not remembered; the order still changes for this visit.
    }
    window.dispatchEvent(new Event(SORT_CHANGED))
  }, [])
  return [sort, set]
}

/** The compact Sort menu above a workspace list. */
export function WorkspaceSortMenu({
  value,
  onChange,
  className,
}: {
  value: WorkspaceSort
  onChange: (sort: WorkspaceSort) => void
  className?: string
}) {
  const current = WORKSPACE_SORTS.find((s) => s.id === value) ?? WORKSPACE_SORTS[0]
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="outline"
            size="sm"
            className={cn('h-8 gap-1.5 bg-card px-2.5 text-xs shadow-xs', className)}
            aria-label={`Sort: ${current.label}`}
            title={current.hint}
            data-testid="workspace-sort"
          />
        }
      >
        <ArrowUpDown className="size-3.5 text-primary" aria-hidden />
        <span className="truncate">{current.label}</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        <DropdownMenuRadioGroup value={value} onValueChange={(v) => onChange(v as WorkspaceSort)}>
          {WORKSPACE_SORTS.map((s) => (
            <DropdownMenuRadioItem key={s.id} value={s.id} title={s.hint} closeOnClick data-testid={`workspace-sort-${s.id}`}>
              {s.label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** Rows loaded at once: the whole authorised set, so the table holds what its counter says. */
const AUTO_LOAD_LIMIT = 2000
const AUTO_PAGE = 100

/**
 * One view's rows: every page of the person's authorised set is loaded (up to AUTO_LOAD_LIMIT), so the
 * rows equal the tab's counter; Load more remains only beyond that. Refetched when the view or filters
 * change (search debounced).
 */
export function useInventoryList(view: InventoryView | null, filters: InventoryFilters) {
  const [items, setItems] = useState<InventoryItem[]>([])
  const [cursor, setCursor] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [membershipResolved, setMembershipResolved] = useState(true)
  const [total, setTotal] = useState<number | null>(null)
  const [q, setQ] = useState(filters.q ?? '')
  const generation = useRef(0)
  const [tick, setTick] = useState(0)
  useOnWorkspacesRefreshed(() => setTick((t) => t + 1))

  useEffect(() => {
    const t = setTimeout(() => setQ(filters.q ?? ''), 250)
    return () => clearTimeout(t)
  }, [filters.q])

  const key = JSON.stringify({ ...filters, q })
  useEffect(() => {
    if (!view) return
    const controller = new AbortController()
    const gen = ++generation.current
    setLoading(true)
    setError(null)
    const load = async () => {
      const f = { ...JSON.parse(key) }
      let page = await listMyInventory(view, f, null, controller.signal, AUTO_PAGE)
      let rows = page.items
      while (page.nextCursor && rows.length < AUTO_LOAD_LIMIT && gen === generation.current) {
        page = await listMyInventory(view, f, page.nextCursor, controller.signal, AUTO_PAGE)
        rows = [...rows, ...page.items]
      }
      return { page, rows }
    }
    load()
      .then(({ page, rows }) => {
        if (gen !== generation.current) return
        setItems(rows)
        setCursor(page.nextCursor)
        setMembershipResolved(page.membershipResolved)
        setTotal(page.total ?? null)
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return
        setItems([])
        setTotal(null)
        setError(err instanceof ApiError ? err.message : 'Your sites and Teams could not be loaded.')
      })
      .finally(() => gen === generation.current && setLoading(false))
    return () => controller.abort()
  }, [view, key, tick])

  const more = useCallback(async () => {
    if (!view || !cursor) return
    const gen = generation.current
    setLoading(true)
    try {
      const page = await listMyInventory(view, JSON.parse(key), cursor)
      if (gen !== generation.current) return
      setItems((prev) => [...prev, ...page.items])
      setCursor(page.nextCursor)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'More could not be loaded.')
    } finally {
      setLoading(false)
    }
  }, [view, cursor, key])

  const replace = useCallback((item: InventoryItem) => {
    setItems((prev) => prev.map((i) => (i.siteId === item.siteId ? { ...i, ...item } : i)))
  }, [])

  return { items, loading, error, hasMore: !!cursor, more, replace, membershipResolved, total }
}

/**
 * The site a page was asked to open on, when it isn't among the rows loaded
 * so far (a later page, another filter): read on its own, so it still opens.
 */
export function useRequestedSite(siteId: string | null, items: InventoryItem[]) {
  const [site, setSite] = useState<InventoryItem | null>(null)
  const loaded = !siteId || items.some((i) => i.siteId === siteId)
  useEffect(() => {
    if (!siteId || loaded) return
    const controller = new AbortController()
    getMySite(siteId, controller.signal)
      .then(setSite)
      .catch(() => undefined)
    return () => controller.abort()
  }, [siteId, loaded])
  return site && site.siteId === siteId ? site : null
}

/**
 * What Manage Workspaces lists and has selected (both themes). It opens on All
 * Workspaces; on one view and site when a My Workspaces row opened it; or on a
 * RENORYS workspace by id (Home, Needs attention, Archive…), which stays
 * selected until another row is picked.
 */
export function useManageInventory({
  initialWorkspaceId,
  initialView,
  q,
  unique,
  notScanned,
}: {
  initialWorkspaceId: string | null
  initialView: string | null
  q: string
  unique: boolean
  notScanned: boolean
}) {
  const opened = resolveInventoryView(initialView)
  const opensOnSite = opened !== null
  const [view, setView] = useState<InventoryView>(opened?.view ?? 'all')
  // An earlier tab's address opens the tab it became with its filter, until another view is picked.
  const [opening, setOpening] = useState(opened?.filters ?? {})
  const [selectedSiteId, setSelectedSiteId] = useState<string | null>(opensOnSite ? initialWorkspaceId : null)
  const [pinnedWorkspaceId, setPinnedWorkspaceId] = useState<string | null>(opensOnSite ? null : initialWorkspaceId)
  const { counts, discoveredAt, times } = useInventoryCounts()
  const [sort, setSort] = useWorkspaceSort()
  const inventory = useInventoryList(view, { ...opening, q, unique, notScanned, sort })
  const requestedSite = useRequestedSite(selectedSiteId, inventory.items)
  const pinnedRow = pinnedWorkspaceId ? inventory.items.find((i) => i.workspaceId === pinnedWorkspaceId) : undefined
  const selectedSite =
    inventory.items.find((i) => i.siteId === selectedSiteId) ??
    requestedSite ??
    pinnedRow ??
    (pinnedWorkspaceId ? null : (inventory.items[0] ?? null))
  return {
    view,
    counts,
    discoveredAt,
    times,
    inventory,
    selectedSite,
    pinnedWorkspaceId,
    sort,
    setSort,
    changeView: (next: InventoryView) => {
      setView(next)
      setOpening({})
      setSelectedSiteId(null)
      setPinnedWorkspaceId(null)
    },
    selectSite: (item: InventoryItem) => {
      setSelectedSiteId(item.siteId)
      setPinnedWorkspaceId(null)
    },
    openWorkspace: (workspaceId: string) => {
      setPinnedWorkspaceId(workspaceId)
      setSelectedSiteId(null)
    },
  }
}

/** The four workspace views, as My Workspaces' tabs: the same labels and counters. */
export function ManageViewPicker({
  value,
  onChange,
  counts,
}: {
  value: InventoryView
  onChange: (view: InventoryView) => void
  counts: Partial<Record<InventoryView, number>>
}) {
  const label = INVENTORY_VIEWS.find((v) => v.id === value)?.label ?? value
  const count = counts[value]
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button variant="outline" className="w-full justify-between" data-testid="manage-source" />}
      >
        <span className="truncate">
          {label}
          {count !== undefined && <span className="text-muted-foreground"> ({count})</span>}
        </span>
        <ChevronDown aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-72">
        <DropdownMenuRadioGroup value={value} onValueChange={(v) => onChange(v as InventoryView)}>
          {INVENTORY_VIEWS.map((v) => (
            <DropdownMenuRadioItem key={v.id} value={v.id} title={v.hint} closeOnClick>
              {v.label}
              <span className="ml-auto text-muted-foreground">{counts[v.id] ?? ''}</span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

const freshness: Record<PermissionStatus, { tone: Tone; label: string }> = {
  verified: { tone: 'success', label: 'Verified' },
  stale: { tone: 'warning', label: 'Needs re-verifying' },
  unresolved: { tone: 'neutral', label: 'Not verified yet' },
  failed: { tone: 'danger', label: 'Couldn’t verify' },
}

export function ProductChip({ item, size = 'md' }: { item: Pick<InventoryItem, 'product'>; size?: 'sm' | 'md' }) {
  return <WorkspaceTypeChip type={item.product === 'teams' ? 'Microsoft Team' : 'SharePoint Site'} size={size} />
}

const GOVERNANCE_TONE: Record<GovernanceStatus, Tone> = { managed: 'success', 'not-managed': 'neutral', pending: 'info' }

/** Managed, registered only, or enrolment pending: one status per registered workspace. */
export const governanceOf = (i: Pick<InventoryItem, 'governance' | 'governanceStatus'>): GovernanceStatus =>
  i.governanceStatus ?? (i.governance === 'managed' ? 'managed' : i.governance === 'onboarding' ? 'pending' : 'not-managed')

/** The governance status as My Workspaces' Governance column and Manage Workspaces' rows show it. */
export function GovernanceBadge({ item }: { item: Pick<InventoryItem, 'governance' | 'governanceStatus'> }) {
  const g = governanceOf(item)
  return (
    <Tooltip>
      <TooltipTrigger render={<span className="inline-flex cursor-default" data-governance={g} />}>
        <ToneBadge tone={GOVERNANCE_TONE[g]}>{GOVERNANCE_LABELS[g]}</ToneBadge>
      </TooltipTrigger>
      <TooltipContent className="max-w-xs">{GOVERNANCE_HINTS[g]}</TooltipContent>
    </Tooltip>
  )
}

/** "Open Teams" for someone in the Team itself: the Team's own link is read from Microsoft 365 when asked. */
export function OpenTeamsButton({ siteId, className }: { siteId: string; className?: string }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  async function open() {
    setBusy(true)
    setError(null)
    // Opened now, on the click, so the browser doesn't block it; pointed at Teams once the link is read.
    const tab = window.open('', '_blank')
    try {
      const { url } = await getTeamLink(siteId)
      if (tab) tab.location.href = url
      else window.location.assign(url)
    } catch (err) {
      tab?.close()
      setError(err instanceof ApiError ? err.message : 'The Team could not be opened.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <span className="inline-flex flex-col items-start gap-1">
      <Button variant="outline" size="sm" onClick={open} disabled={busy} className={className} data-testid="open-teams">
        {busy ? <Loader2 className="animate-spin" aria-hidden /> : <ExternalLink aria-hidden />}
        Open Teams
      </Button>
      {error && <span className="max-w-xs text-xs text-destructive">{error}</span>}
    </span>
  )
}

/**
 * Every way the person has access to a site, strongest first: the role and permission level,
 * and the path it comes by (you → the group you are in → the group that was given access →
 * the SharePoint group → the permission level). Only what Microsoft 365 returned.
 */
export function AccessPaths({ detail }: { detail: InventoryDetail }) {
  const paths: AccessPath[] = detail.accessPaths ?? []
  if (paths.length === 0) return null
  return (
    <div className="flex flex-col gap-2" data-testid="access-paths">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold text-foreground">How you have access</h3>
        <span className="text-xs text-muted-foreground">
          {paths.length === 1 ? 'One source' : `${paths.length} sources`} · whole site
        </span>
      </div>
      <ul className="flex flex-col divide-y divide-border/60 rounded-lg border border-border/70">
        {paths.map((p, i) => (
          <li key={i} className="flex flex-col gap-1.5 px-3 py-2.5 text-sm" data-testid="access-path">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-medium text-foreground">
                {p.role} — {p.label}
              </span>
              <span className="text-muted-foreground">{p.levels.join(', ')}</span>
            </div>
            <ol className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-muted-foreground" aria-label="Access path">
              {p.chain.map((step, n) => (
                <li key={n} className="flex items-center gap-1.5">
                  {n > 0 && <ChevronRight className="size-3.5 shrink-0" aria-hidden />}
                  <span className={cn(n === p.chain.length - 1 && 'font-medium text-foreground/80')}>{step}</span>
                </li>
              ))}
            </ol>
            <p className="text-xs text-muted-foreground">
              {p.viaGroup
                ? p.nested === true
                  ? `Indirect: you are in a group inside ${p.groupName ?? 'this group'}.`
                  : p.nested === false
                    ? `Indirect: you are a member of ${p.groupName ?? 'this group'}.`
                    : 'Indirect: through a group you belong to.'
                : p.everyone
                  ? 'Indirect: given to everyone in the organisation.'
                  : 'Direct: given to you by name.'}
              {p.groupType ? ` ${p.groupType}.` : ''}
            </p>
          </li>
        ))}
      </ul>
      {detail.accessNote && <p className="text-xs text-muted-foreground">{detail.accessNote}</p>}
      {detail.itemLevelNote && <p className="text-xs text-muted-foreground">{detail.itemLevelNote}</p>}
    </div>
  )
}

export function InventoryRows({
  items,
  selectedId,
  onSelect,
  loading,
  hasMore,
  onMore,
  emptyText,
}: {
  items: InventoryItem[]
  selectedId: string | null
  onSelect: (item: InventoryItem) => void
  loading: boolean
  hasMore: boolean
  onMore: () => void
  emptyText: string
}) {
  return (
    <ul className="-mx-4 flex flex-col border-t border-border/70" data-testid="inventory-rows">
      {loading && items.length === 0 &&
        [0, 1, 2, 3].map((i) => (
          <li key={`skeleton-${i}`} className="px-4 py-2">
            <Skeleton className="h-10 w-full" />
          </li>
        ))}
      {!loading && items.length === 0 && (
        <li className="px-4 py-8 text-center text-sm text-muted-foreground">{emptyText}</li>
      )}
      {items.map((item) => {
        const isSelected = selectedId === item.siteId
        return (
          <li key={item.siteId} className="border-b border-border/60 last:border-b-0">
            <button
              type="button"
              aria-current={isSelected ? 'true' : undefined}
              onClick={() => onSelect(item)}
              className={cn(
                'relative flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors duration-150',
                isSelected ? 'bg-brand-muted/70' : 'hover:bg-muted/40',
              )}
            >
              {isSelected && <span className="absolute inset-y-0 left-0 w-0.5 bg-primary" aria-hidden />}
              <span className="flex min-w-0 flex-1 flex-col gap-1">
                <span
                  className={cn('truncate text-sm font-semibold', isSelected ? 'text-primary' : 'text-foreground')}
                  data-testid="inventory-row-name"
                >
                  {item.isFavourite && <Star className="mr-1 inline size-3.5 fill-current text-warning" aria-label="Favourite" />}
                  {item.name}
                </span>
                <span className="truncate text-xs text-muted-foreground">
                  {[item.role, item.division].filter(Boolean).join(' · ')}
                </span>
                <span className="flex flex-wrap gap-1" data-testid="inventory-row-governance">
                  <GovernanceBadge item={item} />
                  {(item.permissionStatus === 'unresolved' || item.permissionStatus === 'failed') && (
                    <ToneBadge tone={freshness[item.permissionStatus].tone}>
                      {item.permissionStatus === 'unresolved'
                        ? 'Verifying with Microsoft 365'
                        : freshness.failed.label}
                    </ToneBadge>
                  )}
                </span>
              </span>
              <ProductChip item={item} size="sm" />
              <ChevronRight className="size-4 shrink-0 text-muted-foreground/70" aria-hidden />
            </button>
          </li>
        )
      })}
      {hasMore && (
        <li className="px-4 py-2">
          <Button variant="ghost" size="sm" className="w-full text-primary" onClick={onMore} disabled={loading}>
            {loading && <Loader2 className="animate-spin" aria-hidden />}
            Load more
          </Button>
        </li>
      )}
    </ul>
  )
}

function when(iso: string | null): string {
  if (!iso) return 'never'
  const d = new Date(iso)
  return d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
}

/** A site from the inventory: who you are on it, how fresh that is, and what you can do. */
export function InventorySiteDetail({
  item,
  onChanged,
  onOpenWorkspace,
}: {
  item: InventoryItem
  onChanged: (item: InventoryItem) => void
  /** Opens a RENORYS-managed workspace in the workspace detail. */
  onOpenWorkspace?: (workspaceId: string) => void
}) {
  const [detail, setDetail] = useState<InventoryDetail | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<'verify' | 'favourite' | null>(null)
  const [enrolOpen, setEnrolOpen] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    setDetail(null)
    setError(null)
    getMySite(item.siteId, controller.signal)
      .then(setDetail)
      .catch((err: unknown) => {
        if (!controller.signal.aborted) setError(err instanceof ApiError ? err.message : 'The site could not be loaded.')
      })
    return () => controller.abort()
  }, [item.siteId])

  const shown = detail ?? item
  const fresh = freshness[shown.permissionStatus]

  async function verify() {
    setBusy('verify')
    setError(null)
    try {
      const d = await verifyMySite(item.siteId)
      setDetail(d)
      onChanged(d)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'The site could not be verified.')
    } finally {
      setBusy(null)
    }
  }

  async function toggleFavourite() {
    setBusy('favourite')
    try {
      await setSiteFavourite(item.siteId, !shown.isFavourite)
      const next = { ...shown, isFavourite: !shown.isFavourite }
      setDetail((d) => (d ? { ...d, isFavourite: next.isFavourite } : d))
      onChanged(next)
      workspacesChanged()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'The favourite could not be changed.')
    } finally {
      setBusy(null)
    }
  }

  return (
    <section
      aria-label={shown.name}
      data-testid="inventory-site-detail"
      className="flex flex-col gap-5 rounded-xl border border-border/70 bg-card p-5 shadow-xs"
    >
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="truncate text-xl font-semibold text-foreground">{shown.name}</h2>
            <ProductChip item={shown} />
            <GovernanceBadge item={shown} />
          </div>
          <a
            href={shown.url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 truncate text-sm text-primary hover:underline"
          >
            {shown.url}
            <ExternalLink className="size-3.5" aria-hidden />
          </a>
        </div>
        <div className="flex flex-wrap gap-2">
          {/* Not until the details have loaded: before that the star would act on the list's older state. */}
          <Button variant="outline" size="sm" onClick={toggleFavourite} disabled={busy !== null || (!detail && !error)}>
            <Star className={cn(shown.isFavourite && 'fill-current text-warning')} aria-hidden />
            {shown.isFavourite ? 'Favourite' : 'Add to favourites'}
          </Button>
          <Button variant="outline" size="sm" onClick={verify} disabled={busy !== null} data-testid="verify-site">
            {busy === 'verify' ? <Loader2 className="animate-spin" aria-hidden /> : <RefreshCw aria-hidden />}
            Verify now
          </Button>
          <a
            href={shown.url}
            target="_blank"
            rel="noreferrer"
            className={buttonVariants({ variant: 'outline', size: 'sm' })}
            data-testid="open-sharepoint"
          >
            <ExternalLink aria-hidden />
            Open SharePoint
          </a>
          {/* Only for someone in the Team itself: access to its SharePoint site alone is not membership. */}
          {shown.product === 'teams' && shown.teamMember && <OpenTeamsButton siteId={shown.siteId} />}
          {shown.workspaceId && onOpenWorkspace && (
            <Button size="sm" onClick={() => onOpenWorkspace(shown.workspaceId!)}>
              Open workspace
            </Button>
          )}
        </div>
      </header>

      {error && <p className="text-sm text-destructive">{error}</p>}

      <dl className="grid grid-cols-1 gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
        {shown.businessOwner && <Field label="Business Ownership">{shown.businessOwner}</Field>}
        <Field label={shown.businessOwner ? 'Your Microsoft 365 role' : 'Your role'}>{shown.role ?? '—'}</Field>
        <Field label="Access via">{shown.accessVia ?? '—'}</Field>
        {shown.product === 'teams' && (
          <Field label="Microsoft Teams">
            {shown.teamMember
              ? 'You are in the Team'
              : 'You are not in the Team: your access is to its SharePoint site only'}
          </Field>
        )}
        <Field label="Type">{kindLabel(shown.kind)}</Field>
        <Field label="Permissions">
          <ToneBadge tone={fresh.tone}>{fresh.label}</ToneBadge>
        </Field>
        <Field label="Permissions last verified">{when(shown.verifiedAt)}</Field>
        {shown.division && <Field label="Division">{shown.division}</Field>}
        {shown.sensitivity && <Field label="Sensitivity">{shown.sensitivity}</Field>}
        {shown.uniquePermissions !== null && (
          <Field label="Unique permissions">
            {shown.uniquePermissions > 0 ? `${shown.uniquePermissions} item(s) break inheritance` : 'None found'}
          </Field>
        )}
        <Field label="Governance">
          <GovernanceBadge item={shown} />
        </Field>
      </dl>

      {detail && <AccessPaths detail={detail} />}

      {!shown.canManage && shown.manageBlockedReason && (
        <p className="rounded-lg bg-muted/60 px-3 py-2 text-sm text-muted-foreground">{shown.manageBlockedReason}</p>
      )}

      {detail?.enrolmentRequest && (
        <EnrolmentPendingNote request={detail.enrolmentRequest} />
      )}
      {detail?.canRequestEnrolment && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border/70 px-4 py-3">
          <p className="text-sm text-muted-foreground">
            This workspace is registered only. Enrolling it brings it under Workspaces governance; nothing changes
            until an authorised approver decides.
          </p>
          <Button size="sm" onClick={() => setEnrolOpen(true)}>
            Request enrolment
          </Button>
        </div>
      )}
      <EnrolDialog
        open={enrolOpen}
        onOpenChange={setEnrolOpen}
        siteId={item.siteId}
        siteName={shown.name}
        onDone={(req) => {
          setDetail((d) => (d ? { ...d, enrolmentRequest: req, canRequestEnrolment: false } : d))
          workspacesChanged()
        }}
      />
    </section>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-foreground">{children}</dd>
    </div>
  )
}

const KINDS: Record<string, string> = {
  team: 'Team (Microsoft 365 group)',
  'group-site': 'Microsoft 365 group site',
  communication: 'Communication site',
  'team-site': 'Team site (no Microsoft 365 group)',
  classic: 'Classic site',
  channel: 'Channel site (private or shared channel)',
}
const kindLabel = (k: string) => KINDS[k] ?? k

/** A waiting enrolment request: who can decide it, and where this person follows or decides it. */
function EnrolmentPendingNote({ request }: { request: NonNullable<InventoryDetail['enrolmentRequest']> }) {
  const people = request.approvers ?? []
  const own = request.isOwnRequest
  return (
    <div
      className={cn(
        'flex flex-col gap-1 rounded-lg px-3 py-2 text-sm break-words [overflow-wrap:anywhere]',
        request.blockedReason ? 'bg-destructive/10 text-destructive' : 'bg-brand-muted text-primary',
      )}
      data-testid="enrolment-pending-note"
    >
      <p>
        Enrolment requested {when(request.createdAt)} by {own ? 'you' : request.requestedBy}. The workspace stays
        registered only until it is decided.
      </p>
      {request.blockedReason ? (
        <p>{request.blockedReason}</p>
      ) : (
        <p>
          {people.length > 0
            ? `Waiting for a decision from ${people.length > 1 ? 'any one of: ' : ''}${people.join(', ')}.`
            : `Who can decide: ${request.requiredRole ?? 'an authorised approver'}.`}
          {own && ' You can’t decide your own request.'}
        </p>
      )}
      {(own || request.canDecide) && (
        <a
          className="w-fit font-medium underline underline-offset-4"
          href={`/?view=${own ? 'my-requests' : 'approvals'}&item=${encodeURIComponent(request.id)}`}
        >
          {own ? 'Follow it under My Tasks → My Requests' : 'Decide it under My Tasks → Approvals'}
        </a>
      )}
    </div>
  )
}

function EnrolDialog({
  open,
  onOpenChange,
  siteId,
  siteName,
  onDone,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  siteId: string
  siteName: string
  onDone: (req: NonNullable<InventoryDetail['enrolmentRequest']>) => void
}) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  async function submit() {
    setBusy(true)
    setError(null)
    try {
      onDone(await requestEnrolment(siteId, text))
      onOpenChange(false)
      setText('')
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'The request could not be sent.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Request enrolment</DialogTitle>
          <DialogDescription>
            Ask for {siteName} to be managed by RENORYS. Your ownership is checked with Microsoft 365 first.
          </DialogDescription>
        </DialogHeader>
        <Textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Why should RENORYS manage this site?"
          aria-label="Justification"
          rows={4}
        />
        {error && <p className="text-sm text-destructive">{error}</p>}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={busy || text.trim().length < 3}>
            {busy ? <Loader2 className="animate-spin" aria-hidden /> : <Check aria-hidden />}
            Submit
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/**
 * Refresh for the person's own workspace views and counts: their group
 * memberships are re-read and their RENORYS workspaces that aren't verified
 * yet are checked with Microsoft 365. Every list and count on the page reloads.
 */
export function WorkspacesRefresh({
  discoveredAt,
  times,
  className,
}: {
  discoveredAt: string | null
  /** The three times, when the page has them: each is said for what it is. */
  times?: InventoryTimes
  className?: string
}) {
  const [busy, setBusy] = useState(false)
  const [refreshedAt, setRefreshedAt] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)

  async function run() {
    setBusy(true)
    setNote(null)
    try {
      const r = await refreshMyWorkspaces()
      setRefreshedAt(r.refreshedAt)
      if (r.throttled) setNote('Refreshed moments ago')
    } catch (err) {
      setNote(err instanceof ApiError ? err.message : 'Couldn’t refresh. Try again.')
    } finally {
      setBusy(false)
      workspacesChanged()
    }
  }

  const mine = refreshedAt ?? times?.refreshedAt ?? null
  const synced = times?.inventorySyncedAt ?? discoveredAt
  const stamp = mine ? `Refreshed ${when(mine)}` : synced ? `Synchronised ${when(synced)}` : null
  const lines: [string, string, string][] = [
    ['Last refreshed by you', mine ? when(mine) : 'Not yet', 'time-refreshed'],
    ['Last inventory synchronisation', synced ? when(synced) : 'Not yet', 'time-synchronised'],
    ['Your access last checked', times?.membershipCheckedAt ? when(times.membershipCheckedAt) : 'Not yet', 'time-membership'],
  ]
  return (
    <span className={cn('flex items-center gap-1.5 text-xs text-muted-foreground', className)}>
      <Button
        variant="ghost"
        size="sm"
        className="h-7 px-2 text-primary"
        onClick={run}
        disabled={busy}
        title="Check your sites, Teams and counts with Microsoft 365 again"
        data-testid="workspaces-refresh"
      >
        {busy ? <Loader2 className="animate-spin" aria-hidden /> : <RefreshCw aria-hidden />}
        Refresh
      </Button>
      <span role="status" aria-live="polite" data-testid="workspaces-refreshed">
        {[stamp, note].filter(Boolean).join(' · ')}
      </span>
      {times && (
        <Tooltip>
          <TooltipTrigger
            render={
              <button
                type="button"
                className="rounded px-1 text-primary underline-offset-2 hover:underline"
                data-testid="workspaces-times"
              />
            }
          >
            Details
          </TooltipTrigger>
          <TooltipContent className="max-w-sm">
            <dl className="flex flex-col gap-1 text-xs">
              {lines.map(([label, value, id]) => (
                <div key={id} className="flex justify-between gap-4" data-testid={id}>
                  <dt>{label}</dt>
                  <dd className="tabular-nums">{value}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-1.5 text-xs opacity-80">
              Each workspace’s own permissions show when they were last verified in its details.
            </p>
          </TooltipContent>
        </Tooltip>
      )}
    </span>
  )
}
