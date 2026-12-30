'use client'

/**
 * Administration › Reports › Workspace Governance (both themes; Service Administrators).
 *
 * One set of filters (division, type) above everything: tiles, charts, trends, the table and filtered
 * exports all read the same report rows. A tile, chart segment or bar narrows the table (drill-down);
 * selecting it again clears it. Unique Permissions results are shown as Complete, Capped, Failed,
 * Scanning or Not scanned, never "no unique permissions" for a workspace that wasn't scanned. A
 * workspace locked to No access shows its last successfully read figures and says so.
 */

import { useCallback, useEffect, useMemo, useState } from 'react'
import { ChevronDown, Columns3, Download, ExternalLink, Search, X } from 'lucide-react'

import {
  downloadWorkspaceReport,
  getWorkspaceDashboard,
  getWorkspaceReportRow,
  getWorkspaceRows,
  getWorkspaceTrends,
  type ReportColumn,
  type RowsPage,
  type Trends,
  type WorkspaceDashboard,
  type WorkspaceRow,
  type WorkspaceSort,
} from '@/lib/api/reports'
import { setLifecycleTarget } from '@/lib/lifecycle-target'
import { cn } from '@/lib/utils'
import { useDivisionLabel } from '@/hooks/use-division-label'
import { PeopleValidity, validityColor, validitySummary } from '@/components/shared/administration/reports/validity'
import { useShellNavigation } from '@/components/app-shell/app-shell'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { ActionError, LoadingRows, errorText, formatWhen } from '@/components/shared/governance/kit-page'
import { BarList, Donut, Trend, type Bar } from '@/components/shared/administration/reports/charts'

/** The approved classification colours (fixed order; validated in the mock-up review). */
export const CLASS_COLORS: Record<string, string> = {
  Internal: '#257de0',
  Confidential: '#f47230',
  'Strictly Confidential': '#00b894',
  'External Limited': '#f2a600',
}
const CLASS_ORDER = ['Internal', 'Confidential', 'Strictly Confidential', 'External Limited']
const GOOD = '#127a2e'
const WARN = '#9a5b00'
const BAD = '#c03535'
const NEUTRAL = '#8a96a8'

const RENEWALS: { key: string; label: string; color: string }[] = [
  { key: 'overdue', label: 'Overdue', color: BAD },
  { key: 'due30', label: 'Due in 30 days', color: '#f2a600' },
  { key: 'due90', label: 'Due in 31–90 days', color: '#257de0' },
  { key: 'ok', label: 'On track', color: GOOD },
  { key: 'not_set', label: 'No renewal date', color: NEUTRAL },
]
const SCANS: { key: string; label: string; color: string; note: string }[] = [
  { key: 'complete', label: 'Complete', color: '#257de0', note: 'every item detailed' },
  { key: 'capped', label: 'Capped', color: '#f2a600', note: 'counts exact, details for the first 500' },
  { key: 'failed', label: 'Failed', color: BAD, note: 'figures from the previous complete scan, if any' },
  { key: 'running', label: 'Scanning', color: '#6c7a92', note: 'a scan is running' },
  { key: 'not_scanned', label: 'Not scanned', color: NEUTRAL, note: 'no scan yet: not reported as having none' },
]
const ISSUES: { key: string; label: string }[] = [
  { key: 'overdue', label: 'Overdue renewal' },
  { key: 'owners', label: 'Invalid or missing owners' },
  { key: 'violations', label: 'Open policy violations' },
  { key: 'locked', label: 'Locked' },
  { key: 'unique', label: 'Unique permissions' },
]
const SORTABLE: Partial<Record<string, WorkspaceSort>> = {
  name: 'name',
  renewalLabel: 'renewal',
  storageBytes: 'storage',
  lastActivityAt: 'activity',
  ownerStatusLabel: 'owners',
  uniqueItems: 'unique',
}
const COLS_KEY = 'renorys.reports.workspace.columns'
const PAGE = 50

interface Drill {
  value: string
  label: string
}

const fmt = (n: number | null | undefined) => (n === null || n === undefined ? '—' : n.toLocaleString('en-GB'))

function bytes(n: number | null): string {
  if (n === null || n === undefined) return '—'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let v = n
  let i = 0
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024
    i += 1
  }
  return `${v.toFixed(v >= 10 || i === 0 ? 0 : 1)} ${units[i]}`
}

function tone(color: string, text: string) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ background: color }} />
      {text}
    </span>
  )
}

function renewColor(r: WorkspaceRow) {
  return RENEWALS.find((x) => x.key === r.renewal)?.color ?? NEUTRAL
}

/** A division as Taxonomy names it: "Information Technology (IT)". */
function DivisionText({ name }: { name: string | null | undefined }) {
  const label = useDivisionLabel()
  return <>{name ? label(name) : '—'}</>
}

function cell(r: WorkspaceRow, key: string): React.ReactNode {
  switch (key) {
    case 'division':
      return <DivisionText name={r.division} />
    case 'name':
      return (
        <span className="flex flex-col">
          <span className="font-medium text-foreground">{r.name}</span>
          {r.url && <span className="truncate text-xs text-muted-foreground">{r.url.replace(/^https:\/\/[^/]+/, '')}</span>}
        </span>
      )
    case 'classification':
      return r.classification ? tone(CLASS_COLORS[r.classification] ?? NEUTRAL, r.classification) : '—'
    case 'primaryOwner':
    case 'secondaryOwner':
      return r[key] ?? <span className="text-muted-foreground">None</span>
    case 'ownerStatusLabel':
      return tone(validityColor(r.ownerCategory, r.ownerStatus), r.ownerStatusLabel ?? '—')
    case 'renewalLabel':
      return tone(renewColor(r), r.renewalLabel)
    case 'renewalDue':
    case 'lastRenewedAt':
      return formatWhen(r[key], false)
    case 'lockLabel':
      return r.lock && r.lock !== 'none' ? tone(r.lock === 'noaccess' ? BAD : WARN, r.lockLabel ?? '') : <span className="text-muted-foreground">Not locked</span>
    case 'scanLabel': {
      const s = SCANS.find((x) => x.key === r.scan) ?? SCANS[4]
      return (
        <span className="flex flex-col">
          {tone(s.color, s.label)}
          {r.scan === 'capped' && <span className="text-xs text-muted-foreground">{fmt(r.uniqueItems)} items · details for {fmt(r.uniqueDetailed)}</span>}
          {r.scan === 'failed' && <span className="text-xs text-muted-foreground">{r.scannedAt ? `Showing the scan of ${formatWhen(r.scannedAt, false)}` : 'No complete scan yet'}</span>}
        </span>
      )
    }
    case 'uniqueItems':
      return r.scan === 'not_scanned' || r.scan === null ? <span className="text-muted-foreground">Not scanned</span> : fmt(r.uniqueItems)
    case 'storageBytes':
      return bytes(r.storageBytes)
    case 'lastActivityAt':
    case 'scannedAt':
    case 'createdAt':
    case 'siteDataRefreshedAt':
      return (
        <span className={cn(r.siteDataStale && (key === 'lastActivityAt' || key === 'siteDataRefreshedAt') && 'text-warning-foreground')}>
          {formatWhen(r[key], false)}
          {r.siteDataStale && key === 'lastActivityAt' && <span className="block text-xs">as last read</span>}
        </span>
      )
    case 'openViolations':
      return r.openViolations ? <span className="font-medium text-destructive">{r.openViolations}</span> : '0'
    default: {
      const v = (r as unknown as Record<string, unknown>)[key]
      return v === null || v === undefined || v === '' ? '—' : typeof v === 'number' ? fmt(v) : String(v)
    }
  }
}

function loadCols(all: ReportColumn[]): string[] {
  try {
    const saved = JSON.parse(localStorage.getItem(COLS_KEY) ?? 'null') as string[] | null
    if (Array.isArray(saved)) {
      const known = saved.filter((k) => all.some((c) => c.key === k))
      if (known.length) return known
    }
  } catch {
    // unreadable: defaults
  }
  return all.filter((c) => c.default).map((c) => c.key)
}

/** The types a division has ('' = every division), by name, with their counts (null when the API doesn't give them). */
function typesIn(options: WorkspaceDashboard['options'] | undefined, division: string): { kind: string; count: number | null }[] {
  if (!options) return []
  if (!options.combinations) return options.kinds.map((kind) => ({ kind, count: null }))
  const counts = new Map<string, number>()
  for (const c of options.combinations) {
    if (c.kind && (!division || c.division === division)) counts.set(c.kind, (counts.get(c.kind) ?? 0) + c.count)
  }
  return [...counts].map(([kind, count]) => ({ kind, count })).sort((a, b) => a.kind.localeCompare(b.kind))
}

const withCount = (label: string, count: number | null | undefined) => (count == null ? label : `${label} (${fmt(count)})`)

export function WorkspaceReport({ columns, refreshedAt }: { columns: ReportColumn[]; refreshedAt: string | null }) {
  const divisionText = useDivisionLabel()
  const navigate = useShellNavigation()
  const [division, setDivision] = useState('')
  const [kind, setKind] = useState('')
  const [drill, setDrill] = useState<Drill | null>(null)
  const [q, setQ] = useState('')
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<WorkspaceSort>('renewal')
  const [desc, setDesc] = useState(false)
  const [offset, setOffset] = useState(0)
  const [visible, setVisible] = useState<string[]>(() => columns.filter((c) => c.default).map((c) => c.key))
  const [dash, setDash] = useState<WorkspaceDashboard | null>(null)
  const [trends, setTrends] = useState<Trends | null>(null)
  const [rows, setRows] = useState<RowsPage<WorkspaceRow> | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [selected, setSelected] = useState<WorkspaceRow | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)

  useEffect(() => setVisible(loadCols(columns)), [columns])
  useEffect(() => {
    const t = setTimeout(() => setQuery(q.trim()), 250)
    return () => clearTimeout(t)
  }, [q])

  const filters = useMemo(() => ({ division: division || undefined, kind: kind || undefined }), [division, kind])

  // Tiles, charts and trends: the shared filters only.
  useEffect(() => {
    const controller = new AbortController()
    Promise.all([getWorkspaceDashboard(filters, controller.signal), getWorkspaceTrends(filters, controller.signal)])
      .then(([d, t]) => {
        setDash(d)
        setTrends(t)
        setError(null)
      })
      .catch((e) => !controller.signal.aborted && setError(errorText(e, "Couldn't load the report.")))
    return () => controller.abort()
  }, [filters, refreshedAt])

  // The table: the shared filters, the drill-down and the search.
  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    getWorkspaceRows({ ...filters, drill: drill?.value, q: query || undefined, sort, desc, offset, limit: PAGE }, controller.signal)
      .then((p) => {
        setRows(p)
        setError(null)
      })
      .catch((e) => !controller.signal.aborted && setError(errorText(e, "Couldn't load the report rows.")))
      .finally(() => !controller.signal.aborted && setLoading(false))
    return () => controller.abort()
  }, [filters, drill, query, sort, desc, offset, refreshedAt])

  const pick = useCallback((kindOf: string, value: string, label: string) => {
    const v = `${kindOf}:${value}`
    setDrill((d) => (d?.value === v || v === 'tile:all' ? null : { value: v, label }))
    setOffset(0)
    setSelected(null)
  }, [])
  const selectedOf = (kindOf: string) => (drill?.value.startsWith(`${kindOf}:`) ? drill.value.slice(kindOf.length + 1) : null)

  const setCols = (keys: string[]) => {
    setVisible(keys)
    try {
      localStorage.setItem(COLS_KEY, JSON.stringify(keys))
    } catch {
      // private mode: not remembered
    }
  }
  const shownCols = columns.filter((c) => visible.includes(c.key))

  async function exportAs(format: 'csv' | 'xlsx', scope: 'filtered' | 'all') {
    setBusy(`${format}-${scope}`)
    setNote(null)
    try {
      const keys = scope === 'all' ? columns.map((c) => c.key) : visible
      const name = await downloadWorkspaceReport(format, scope, { ...filters, drill: drill?.value, q: query || undefined, sort }, keys)
      setNote(`Downloaded ${name}.`)
    } catch (e) {
      setNote(errorText(e, "The export couldn't be downloaded."))
    } finally {
      setBusy(null)
    }
  }

  async function open(r: WorkspaceRow) {
    setSelected(r)
    try {
      setSelected(await getWorkspaceReportRow(r.id))
    } catch {
      // keep the row as listed
    }
  }

  // Type follows Division: only the types the selected division has.
  const types = typesIn(dash?.options, division)
  const allTypes = dash?.options.combinations?.reduce((n, c) => (!division || c.division === division ? n + c.count : n), 0)
  // The selected type can lose its last workspace in a report update: keep it listed, so the filter in force is shown.
  const typeOptions = kind && !types.some((t) => t.kind === kind) ? [...types, { kind, count: 0 }] : types
  const onlyType = !kind && types.length === 1 && types[0].count === allTypes ? types[0] : null

  const total = dash?.total ?? 0
  const share = (n: number) => (total ? `${((n / total) * 100).toFixed(1)}% of workspaces` : '—')
  const tiles = dash
    ? [
        { key: 'all', label: 'Total workspaces', value: total, sub: division || kind ? 'In the filtered report' : 'Created or registered in RENORYS' },
        { key: 'due30', label: 'Renewal due in 30 days', value: dash.renewal.due30, sub: share(dash.renewal.due30) },
        { key: 'overdue', label: 'Overdue renewals', value: dash.renewal.overdue, sub: share(dash.renewal.overdue), color: BAD },
        { key: 'owners', label: 'Invalid or missing owners', value: dash.issues.owners, sub: validitySummary(dash.ownerGroups), color: BAD },
        { key: 'locked', label: 'Locked workspaces', value: dash.issues.locked, sub: `${fmt(dash.lock.noaccess + dash.lock.readonly)} in force · ${fmt(dash.lock.pending)} pending`, color: BAD },
        { key: 'violations', label: 'Open policy violations', value: dash.violations.open, sub: `Across ${fmt(dash.violations.workspaces)} workspaces`, color: WARN },
      ]
    : []
  const clsSlices = dash
    ? [
        ...CLASS_ORDER.map((c) => ({ key: c, label: c, value: dash.classification[c] ?? 0, color: CLASS_COLORS[c] })),
        ...Object.entries(dash.classification)
          .filter(([c]) => !CLASS_ORDER.includes(c))
          .map(([c, v]) => ({ key: c, label: c, value: v, color: NEUTRAL })),
      ]
    : []
  const issueBars: Bar[] = dash ? ISSUES.map((i) => ({ key: i.key, label: i.label, value: dash.issues[i.key as keyof typeof dash.issues] })) : []
  const renewBars: Bar[] = dash ? RENEWALS.map((r) => ({ key: r.key, label: r.label, value: dash.renewal[r.key as keyof typeof dash.renewal], color: r.color })) : []
  const scanBars: Bar[] = dash ? SCANS.map((s) => ({ key: s.key, label: s.label, value: dash.scan[s.key as keyof typeof dash.scan], color: s.color, note: s.note })) : []
  const pages = rows ? Math.max(1, Math.ceil(rows.total / PAGE)) : 1

  return (
    <div className="flex flex-col gap-4" data-testid="workspace-report">
      {/* Shared filters: apply to every tile, chart, trend, the table and filtered exports. */}
      <div className="flex flex-wrap items-end gap-3 rounded-lg border border-border bg-card px-4 py-3" role="group" aria-label="Report filters">
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          Division
          <select
            className="h-8 min-w-[10rem] rounded-md border border-input bg-background px-2 text-sm text-foreground"
            value={division}
            onChange={(e) => {
              const next = e.target.value
              const available = typesIn(dash?.options, next)
              setDivision(next)
              // A type the division doesn't have, or its only type, isn't a filter: back to all types.
              if (available.length === 1 || !available.some((t) => t.kind === kind)) setKind('')
              setOffset(0)
            }}
            data-testid="report-division"
          >
            <option value="">All divisions</option>
            {(dash?.options.divisions ?? []).map((d) => (
              <option key={d} value={d}>
                {divisionText(d)}
              </option>
            ))}
          </select>
        </label>
        {onlyType ? (
          <div className="flex flex-col gap-1 text-xs text-muted-foreground">
            Type
            <span className="flex h-8 items-center text-sm text-foreground" data-testid="report-kind-only">
              {withCount(onlyType.kind, onlyType.count)}
            </span>
          </div>
        ) : (
          <label className="flex flex-col gap-1 text-xs text-muted-foreground">
            Type
            <select
              className="h-8 min-w-[9rem] rounded-md border border-input bg-background px-2 text-sm text-foreground"
              value={kind}
              onChange={(e) => {
                setKind(e.target.value)
                setOffset(0)
              }}
              data-testid="report-kind"
            >
              <option value="">{withCount('All types', allTypes)}</option>
              {typeOptions.map((t) => (
                <option key={t.kind} value={t.kind}>
                  {withCount(t.kind, t.count)}
                </option>
              ))}
            </select>
          </label>
        )}
        <p className="min-w-[14rem] flex-1 text-xs text-muted-foreground">
          These filters apply to every tile, chart, trend, the table and filtered exports. Selecting a tile or chart segment narrows the table.
        </p>
        {(division || kind || drill) && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setDivision('')
              setKind('')
              setDrill(null)
              setOffset(0)
            }}
          >
            Clear filters
          </Button>
        )}
      </div>

      <ActionError message={error} />

      <section aria-label="Summary" className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {tiles.map((t) => {
          const on = drill?.value === `tile:${t.key}`
          return (
            <button
              key={t.key}
              type="button"
              aria-pressed={on}
              onClick={() => pick('tile', t.key, t.label)}
              className={cn(
                'flex min-w-0 flex-col gap-1 rounded-lg border bg-card px-4 py-3 text-left shadow-xs hover:border-primary/50',
                on ? 'border-primary ring-1 ring-primary' : 'border-border/70',
              )}
              data-testid={`report-tile-${t.key}`}
            >
              <span className="text-xs text-muted-foreground">{t.label}</span>
              <span className="text-2xl leading-none font-semibold tabular-nums" style={t.color && t.value ? { color: t.color } : undefined}>
                {fmt(t.value)}
              </span>
              <span className="text-xs leading-snug text-muted-foreground">{t.sub}</span>
            </button>
          )
        })}
      </section>

      {dash && (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          <ChartCard title="Workspace classification">
            <Donut
              slices={clsSlices}
              total={total}
              totalLabel="Workspaces"
              selected={selectedOf('cls')}
              onPick={(k, l) => pick('cls', k, l)}
              label="Workspaces by classification"
            />
          </ChartCard>
          <ChartCard title="Governance issues requiring attention" foot="Issues can overlap: one workspace may have more than one finding.">
            <BarList bars={issueBars} total={total} selected={selectedOf('issue')} onPick={(k, l) => pick('issue', k, l)} />
          </ChartCard>
          <ChartCard title="Renewal status" foot="Renewal dates come from the lifecycle policy of each workspace's classification.">
            <BarList bars={renewBars} selected={selectedOf('renew')} onPick={(k, l) => pick('renew', k, l)} />
          </ChartCard>
          <ChartCard
            title="Unique permissions scan results"
            foot="Complete: every item detailed. Capped: counts exact, details held for the first 500. Failed: the last scan failed; figures are from the previous complete scan, if any. Not scanned: no scan yet, so not reported as having no unique permissions."
          >
            <BarList bars={scanBars} selected={selectedOf('scan')} onPick={(k, l) => pick('scan', k, l)} />
          </ChartCard>
          <ChartCard title="Governance trend, last 12 months" foot="From the nightly counts kept for 12 months (counts only, no copies of records).">
            <Trend
              label="Overdue renewals and invalid or missing owners over the last 12 months"
              empty="Trends build up from the first refresh: one point a day."
              series={[
                { key: 'overdue', label: 'Overdue renewals', color: BAD, points: trends?.series.overdue ?? [] },
                { key: 'owners', label: 'Invalid or missing owners', color: '#257de0', points: trends?.series.owners ?? [] },
              ]}
            />
          </ChartCard>
          <ChartCard title="Compliance rate, last 12 months" foot="Compliant: valid Business Owners, renewal in date and no open policy violation.">
            <Trend
              label="Compliance rate over the last 12 months"
              unit="%"
              empty="Trends build up from the first refresh: one point a day."
              series={[{ key: 'compliance', label: 'Compliant', color: GOOD, points: trends?.series.compliance_pct ?? [] }]}
            />
          </ChartCard>
        </div>
      )}

      <div className="flex flex-col gap-4 xl:flex-row xl:items-start">
        <section aria-label="Workspaces" className="min-w-0 flex-[3] rounded-lg border border-border bg-card">
          <div className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-3">
            <div className="relative min-w-[14rem] flex-1">
              <Search className="absolute top-2 left-2.5 size-4 text-muted-foreground" aria-hidden />
              <Input
                value={q}
                onChange={(e) => {
                  setQ(e.target.value)
                  setOffset(0)
                }}
                placeholder="Search workspace, URL, division or owner"
                className="h-8 pl-8"
                aria-label="Search workspaces"
                data-testid="report-search"
              />
            </div>
            {drill && (
              <Button variant="outline" size="sm" className="h-8 gap-1" onClick={() => setDrill(null)} data-testid="report-drill">
                {drill.label} <X className="size-3.5" aria-hidden />
                <span className="sr-only">Remove this filter</span>
              </Button>
            )}
            <DropdownMenu>
              <DropdownMenuTrigger render={<Button variant="outline" size="sm" className="h-8 gap-1.5" data-testid="report-columns" />}>
                <Columns3 className="size-3.5" aria-hidden /> Columns ({shownCols.length})
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="max-h-80 w-60 overflow-y-auto">
                {columns.map((c) => (
                  <DropdownMenuCheckboxItem
                    key={c.key}
                    checked={visible.includes(c.key)}
                    disabled={c.key === 'name'}
                    onCheckedChange={(on) => setCols(on ? columns.filter((x) => x.key === c.key || visible.includes(x.key)).map((x) => x.key) : visible.filter((k) => k !== c.key))}
                  >
                    {c.label}
                  </DropdownMenuCheckboxItem>
                ))}
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => setCols(columns.filter((c) => c.default).map((c) => c.key))}>Reset to default</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <DropdownMenu>
              <DropdownMenuTrigger render={<Button variant="outline" size="sm" className="h-8 gap-1.5" disabled={!!busy} data-testid="report-export" />}>
                <Download className="size-3.5" aria-hidden /> Export <ChevronDown className="size-3.5" aria-hidden />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-80">
                <DropdownMenuGroup>
                  <DropdownMenuLabel>Filtered results ({fmt(rows?.total)})</DropdownMenuLabel>
                  <DropdownMenuItem onClick={() => exportAs('csv', 'filtered')}>CSV, visible columns</DropdownMenuItem>
                  <DropdownMenuItem onClick={() => exportAs('xlsx', 'filtered')}>Excel, visible columns</DropdownMenuItem>
                </DropdownMenuGroup>
                <DropdownMenuSeparator />
                <DropdownMenuGroup>
                  <DropdownMenuLabel>Complete report ({!division && !kind ? fmt(total) : 'all workspaces'}, ignores filters)</DropdownMenuLabel>
                  <DropdownMenuItem onClick={() => exportAs('csv', 'all')}>CSV, all columns</DropdownMenuItem>
                  <DropdownMenuItem onClick={() => exportAs('xlsx', 'all')}>Excel, all columns, with summary and 12-month trend sheets</DropdownMenuItem>
                </DropdownMenuGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
          {note && <p className="border-b border-border px-4 py-2 text-xs text-muted-foreground" role="status">{note}</p>}
          <p className="px-4 pt-2 text-xs text-muted-foreground">Select a row for details. Select a sortable heading to sort.</p>
          {loading && !rows ? (
            <div className="p-4">
              <LoadingRows rows={6} />
            </div>
          ) : (
            <Table data-testid="report-table">
              <TableHeader>
                <TableRow>
                  {shownCols.map((c) => {
                    const s = SORTABLE[c.key]
                    const active = s && s === sort
                    return (
                      <TableHead key={c.key} aria-sort={active ? (desc ? 'descending' : 'ascending') : undefined} className="whitespace-nowrap">
                        {s ? (
                          <button
                            type="button"
                            className="inline-flex items-center gap-1 hover:text-foreground"
                            onClick={() => {
                              if (active) setDesc((d) => !d)
                              else {
                                setSort(s)
                                setDesc(false)
                              }
                              setOffset(0)
                            }}
                          >
                            {c.label}
                            <span aria-hidden className="text-xs">{active ? (desc ? '▼' : '▲') : '↕'}</span>
                          </button>
                        ) : (
                          c.label
                        )}
                      </TableHead>
                    )
                  })}
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows && rows.items.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={shownCols.length} className="py-8 text-center text-muted-foreground">
                      No workspaces match these filters.
                    </TableCell>
                  </TableRow>
                )}
                {rows?.items.map((r) => (
                  <TableRow
                    key={r.id}
                    tabIndex={0}
                    aria-selected={selected?.id === r.id}
                    onClick={() => open(r)}
                    onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), open(r))}
                    className={cn('cursor-pointer align-top', selected?.id === r.id && 'bg-primary/5')}
                    data-testid="report-row"
                  >
                    {shownCols.map((c) => (
                      <TableCell key={c.key} className="max-w-[18rem] text-sm">
                        {cell(r, c.key)}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-3 text-sm text-muted-foreground">
            <span>
              {rows ? `${fmt(rows.total ? offset + 1 : 0)}–${fmt(Math.min(offset + PAGE, rows.total))} of ${fmt(rows.total)}` : '—'} · page{' '}
              {Math.floor(offset / PAGE) + 1} of {pages}
            </span>
            <span className="flex gap-2">
              <Button variant="outline" size="sm" disabled={offset === 0} onClick={() => setOffset((o) => Math.max(0, o - PAGE))}>
                Previous
              </Button>
              <Button variant="outline" size="sm" disabled={!rows || offset + PAGE >= rows.total} onClick={() => setOffset((o) => o + PAGE)}>
                Next
              </Button>
            </span>
          </div>
        </section>
        {selected && (
          <WorkspacePanel
            row={selected}
            onClose={() => setSelected(null)}
            onOversight={() => {
              setLifecycleTarget('workspace-oversight', selected.id)
              navigate('workspace-oversight')
            }}
            onAudit={() => navigate('audit')}
          />
        )}
      </div>
    </div>
  )
}

export function ChartCard({ title, foot, children }: { title: string; foot?: string; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4">
      <h2 className="text-sm font-semibold">{title}</h2>
      {children}
      {foot && <p className="text-xs text-muted-foreground">{foot}</p>}
    </section>
  )
}

function WorkspacePanel({
  row: r,
  onClose,
  onOversight,
  onAudit,
}: {
  row: WorkspaceRow
  onClose: () => void
  onOversight: () => void
  onAudit: () => void
}) {
  const scan = SCANS.find((s) => s.key === r.scan) ?? SCANS[4]
  const sections: { title: string; items: [string, React.ReactNode][] }[] = [
    {
      title: 'Summary',
      items: [
        ['Type', r.kind ?? '—'],
        ['Division', <DivisionText key="division" name={r.division} />],
        ['Classification', r.classification ?? '—'],
        ['External sharing', r.externalSharing ?? '—'],
        ['Created', formatWhen(r.createdAt, false)],
      ],
    },
    {
      title: 'Ownership',
      items: [
        ['Primary', r.primaryOwner ?? 'None'],
        ['Secondary', r.secondaryOwner ?? 'None'],
        ['Validity', `${r.ownerStatusLabel ?? '—'}${r.ownersCheckedAt ? ` · confirmed ${formatWhen(r.ownersCheckedAt)}` : ''}`],
        ...(r.owners ? ([['Each owner', <PeopleValidity key="people" people={r.owners} />]] as [string, React.ReactNode][]) : []),
      ],
    },
    {
      title: 'Renewal',
      items: [
        ['Status', `${r.renewalLabel}${r.renewalDue ? ` · ${formatWhen(r.renewalDue, false)}` : ''}`],
        ['Last renewed', formatWhen(r.lastRenewedAt, false)],
      ],
    },
    {
      title: 'Lock',
      items: [
        ['Status', r.lockLabel ?? 'Not locked'],
        ['Reason', r.lockReasons.length ? r.lockReasons.join('; ') : '—'],
        ['In Microsoft 365', r.lock === 'pending' ? 'Not applied: enforcement is switched off' : r.lock && r.lock !== 'none' ? 'Applied' : '—'],
      ],
    },
    {
      title: 'Access (last scan)',
      items: [
        ['Owners / members', `${fmt(r.ownersCount)} / ${fmt(r.membersCount)}`],
        ['Guests', fmt(r.guestsCount)],
        ['Unique permissions', r.scan === 'not_scanned' || !r.scan ? 'Not scanned' : `${fmt(r.uniqueItems)} items${r.scan === 'capped' ? ' (exact)' : ''}`],
        ['Scan result', `${scan.label}: ${scan.note}`],
        ['Scanned', formatWhen(r.scannedAt)],
      ],
    },
    {
      title: 'Activity and storage',
      items: [
        ['Last activity', formatWhen(r.lastActivityAt, false)],
        ['Storage', bytes(r.storageBytes)],
        ['Files', fmt(r.fileCount)],
        ['Source', `Microsoft 365 usage report${r.usageReportDate ? ` of ${formatWhen(r.usageReportDate, false)}` : ''}`],
      ],
    },
    { title: 'Compliance', items: [['Open violations', String(r.openViolations)]] },
  ]
  return (
    <aside aria-label="Workspace details" className="flex flex-[2] flex-col gap-3 rounded-lg border border-border bg-card p-4 text-sm xl:sticky xl:top-4 xl:max-w-md" data-testid="report-panel">
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 flex-col gap-0.5">
          <strong className="text-base">{r.name}</strong>
          {r.url && (
            <a href={r.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 truncate text-xs text-primary hover:underline">
              {r.url} <ExternalLink className="size-3 shrink-0" aria-hidden />
            </a>
          )}
        </div>
        <Button variant="outline" size="icon-sm" onClick={onClose} aria-label="Close details">
          <X className="size-4" aria-hidden />
        </Button>
      </div>
      <p className={cn('rounded-md px-3 py-2 text-xs', r.siteDataStale ? 'bg-warning-muted text-warning-foreground' : 'bg-primary/5 text-foreground')}>
        {r.siteDataStale
          ? `Locked to No access: RENORYS can't read this site. Activity, storage and access figures are from the last successful read${r.siteDataRefreshedAt ? ` (${formatWhen(r.siteDataRefreshedAt)})` : ''}. Ownership, renewal and lock come from RENORYS records and are current.`
          : `Refreshed ${formatWhen(r.rowRefreshedAt)} from RENORYS records and the daily Microsoft 365 usage report. Opening this panel makes no Microsoft 365 call.`}
      </p>
      {sections.map((s) => (
        <div key={s.title} className="flex flex-col gap-1.5 border-t border-border pt-2.5">
          <span className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{s.title}</span>
          {s.items.map(([k, v]) => (
            <div key={k} className="grid grid-cols-[8.5rem_minmax(0,1fr)] gap-2">
              <span className="text-muted-foreground">{k}</span>
              <span className="break-words">{v}</span>
            </div>
          ))}
        </div>
      ))}
      <div className="flex flex-wrap gap-2 border-t border-border pt-3">
        <Button variant="outline" size="sm" onClick={onOversight}>
          Workspace Renewal &amp; Ownership
        </Button>
        <Button variant="outline" size="sm" onClick={onAudit}>
          Audit
        </Button>
      </div>
    </aside>
  )
}
