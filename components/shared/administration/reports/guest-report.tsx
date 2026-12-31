'use client'

/**
 * Administration › Reports › Guest User Governance (both themes; Service Administrators).
 *
 * The same shape as the Workspace report: one set of filters (source, account) above everything, and
 * a tile, chart segment or bar narrows the table. Sign-in activity uses the last successful sign-in
 * only. Pending invitations, guests with no sign-in recorded and guests whose sign-in data isn't
 * available are shown apart and never counted as inactive. A disabled account is reported on its own,
 * whatever its sign-in activity. The account creation date is never shown as a sign-in.
 *
 * Reporting only: nothing here disables, deletes or changes a guest. Actions stay on Guest Users and
 * Guest Access.
 */

import { useCallback, useEffect, useMemo, useState } from 'react'
import { ChevronDown, Columns3, Download, Search, X } from 'lucide-react'

import {
  downloadGuestReport,
  getGuestDashboard,
  getGuestReportRow,
  getGuestRows,
  getGuestTrends,
  type GuestDashboard,
  type GuestFilters,
  type GuestRow,
  type GuestSort,
  type ReportColumn,
  type RowsPage,
  type Trends,
} from '@/lib/api/reports'
import { cn } from '@/lib/utils'
import { PeopleValidity, validityColor, validitySummary } from '@/components/shared/administration/reports/validity'
import { useShellNavigation } from '@/components/app-shell/app-shell'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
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
import { AccessPaths, CoverageNote } from '@/components/shared/lifecycle/common'
import { ChartCard } from '@/components/shared/administration/reports/workspace-report'

const GOOD = '#127a2e'
const WARN = '#9a5b00'
const BAD = '#c03535'
const NEUTRAL = '#8a96a8'
const GOVERNED = '#257de0'
const ENTRA = '#8a96a8'

/** Sign-in activity in a fixed order. Pending, none recorded and not available are never inactive. */
const ACTIVITY: { key: string; label: (th: number) => string; color: string; signIn: boolean }[] = [
  { key: 'b0', label: () => 'Active, 0–30 days', color: GOOD, signIn: true },
  { key: 'b1', label: () => 'Active, 31–60 days', color: '#257de0', signIn: true },
  { key: 'b2', label: (th) => `Active, 61–${th - 1} days`, color: '#f2a600', signIn: true },
  { key: 'inactive', label: (th) => `Inactive ${th}+ days`, color: BAD, signIn: true },
  { key: 'none_recorded', label: () => 'No sign-in recorded', color: '#6c7a92', signIn: true },
  { key: 'pending', label: () => 'Pending invitation', color: '#b7c0cf', signIn: false },
  { key: 'not_available', label: () => 'Sign-in data not available', color: NEUTRAL, signIn: false },
]
const RENEWALS: { key: string; label: string; color: string }[] = [
  { key: 'overdue', label: 'Overdue', color: BAD },
  { key: 'due30', label: 'Due in 30 days', color: '#f2a600' },
  { key: 'pending', label: 'Renewal in progress', color: '#257de0' },
  { key: 'ok', label: 'On track', color: GOOD },
]
const SORTABLE: Partial<Record<string, GuestSort>> = {
  displayName: 'name',
  activityLabel: 'signin',
  lastSignIn: 'signin',
  renewalLabel: 'renewal',
  sourceLabel: 'source',
}
const COLS_KEY = 'renorys.reports.guest.columns'
const PAGE = 50

interface Drill {
  value: string
  label: string
}

const fmt = (n: number | null | undefined) => (n === null || n === undefined ? '—' : n.toLocaleString('en-GB'))
const pct = (n: number, of: number) => (of ? `${((n / of) * 100).toFixed(1)}%` : '—')

function tone(color: string, text: string) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ background: color }} />
      {text}
    </span>
  )
}

function activityColor(r: GuestRow) {
  return ACTIVITY.find((a) => a.key === r.activity)?.color ?? NEUTRAL
}


function renewColor(r: GuestRow) {
  return RENEWALS.find((x) => x.key === r.renewal)?.color ?? NEUTRAL
}

function cell(r: GuestRow, key: string): React.ReactNode {
  switch (key) {
    case 'displayName':
      return (
        <span className="flex flex-col">
          <span className="font-medium text-foreground">{r.displayName ?? '—'}</span>
          {r.mail && <span className="truncate text-xs text-muted-foreground">{r.mail}</span>}
        </span>
      )
    case 'sourceLabel':
      return (
        <span
          className={cn(
            'inline-flex rounded px-1.5 py-0.5 text-xs font-medium',
            r.source === 'renorys' ? 'bg-primary/10 text-primary' : 'bg-muted text-muted-foreground',
          )}
        >
          {r.source === 'renorys' ? 'RENORYS' : 'Entra only'}
        </span>
      )
    case 'activityLabel':
      return tone(activityColor(r), r.activityLabel)
    case 'lastSignIn':
      // The last successful sign-in only. With none on record the reason is shown, never another date.
      return r.lastSignIn ? (
        formatWhen(r.lastSignIn, false)
      ) : (
        <span className="text-muted-foreground">
          {r.signInData === 'not_available' ? 'Not available' : r.activity === 'pending' ? 'Pending invitation' : 'None recorded'}
        </span>
      )
    case 'accountEnabled':
      return r.disabled ? tone(BAD, 'Disabled') : <span className="text-muted-foreground">Enabled</span>
    case 'primarySponsor':
    case 'secondarySponsor':
      return r.source === 'entra' ? <span className="text-muted-foreground">—</span> : (r[key] ?? <span className="text-muted-foreground">None</span>)
    case 'sponsorLabel':
      return r.source === 'entra' ? <span className="text-muted-foreground">Not managed</span> : tone(validityColor(r.sponsorCategory, r.sponsorStatus), r.sponsorLabel)
    case 'entraSponsors':
      return r.entraSponsors.length ? r.entraSponsors.join('; ') : '—'
    case 'renewalLabel':
      return r.renewal === 'na' ? <span className="text-muted-foreground">{r.renewalLabel}</span> : tone(renewColor(r), r.renewalLabel)
    case 'renewalDue':
    case 'createdAt':
      return formatWhen(r[key], false)
    case 'knownWorkspaces':
      return fmt(r.knownWorkspaces)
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

export function GuestReport({
  columns,
  refreshedAt,
  defaultThreshold,
  thresholds,
}: {
  columns: ReportColumn[]
  refreshedAt: string | null
  defaultThreshold: number
  thresholds: number[]
}) {
  const navigate = useShellNavigation()
  const [source, setSource] = useState<'' | 'renorys' | 'entra'>('')
  const [account, setAccount] = useState<'' | 'enabled' | 'disabled'>('')
  const [threshold, setThreshold] = useState(defaultThreshold)
  const [drill, setDrill] = useState<Drill | null>(null)
  const [q, setQ] = useState('')
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<GuestSort>('signin')
  const [desc, setDesc] = useState(false)
  const [offset, setOffset] = useState(0)
  const [visible, setVisible] = useState<string[]>(() => columns.filter((c) => c.default).map((c) => c.key))
  const [dash, setDash] = useState<GuestDashboard | null>(null)
  const [trends, setTrends] = useState<Trends | null>(null)
  const [rows, setRows] = useState<RowsPage<GuestRow> | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [selected, setSelected] = useState<GuestRow | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)

  useEffect(() => setVisible(loadCols(columns)), [columns])
  useEffect(() => setThreshold(defaultThreshold), [defaultThreshold])
  useEffect(() => {
    const t = setTimeout(() => setQuery(q.trim()), 250)
    return () => clearTimeout(t)
  }, [q])

  const filters = useMemo<GuestFilters>(
    () => ({ source: source || undefined, account: account || undefined, threshold }),
    [source, account, threshold],
  )

  // Tiles and charts: the shared filters and the threshold. Trends: the shared filters only.
  useEffect(() => {
    const controller = new AbortController()
    Promise.all([getGuestDashboard(filters, controller.signal), getGuestTrends(filters, controller.signal)])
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
    getGuestRows({ ...filters, drill: drill?.value, q: query || undefined, sort, desc, offset, limit: PAGE }, controller.signal)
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
      const name = await downloadGuestReport(format, scope, { ...filters, drill: drill?.value, q: query || undefined, sort }, keys)
      setNote(`Downloaded ${name}.`)
    } catch (e) {
      setNote(errorText(e, "The export couldn't be downloaded."))
    } finally {
      setBusy(null)
    }
  }

  async function open(r: GuestRow) {
    setSelected(r)
    try {
      setSelected(await getGuestReportRow(r.id, threshold))
    } catch {
      // keep the row as listed
    }
  }

  const si = !!dash?.signInAvailable
  const total = dash?.total ?? 0
  const tiles = dash
    ? [
        { key: 'gov', label: 'Governed by RENORYS', value: dash.governed, sub: total ? `${pct(dash.governed, total)} coverage` : '—' },
        { key: 'entra', label: 'Entra only', value: dash.entra, sub: 'Reported only, never managed' },
        {
          key: 'inactive',
          label: `Inactive ${threshold}+ days`,
          value: si ? dash.activity.inactive : null,
          sub: si ? `Of ${fmt(dash.withSignInData)} with a successful sign-in recorded` : 'Sign-in data not available',
          color: BAD,
        },
        {
          key: 'nodata',
          label: 'No sign-in recorded',
          value: si ? dash.activity.none_recorded : null,
          sub: si ? 'Accepted, no sign-in on record · not inactive' : 'Sign-in data not available',
        },
        { key: 'pending', label: 'Pending invitation', value: dash.activity.pending, sub: 'Not yet accepted · never inactive' },
        {
          key: 'sponsors',
          label: 'Invalid or missing sponsors',
          value: dash.sponsorGroups.invalid + dash.sponsorGroups.missing,
          sub: validitySummary(dash.sponsorGroups),
          color: BAD,
        },
      ]
    : []
  const coverage = dash
    ? [
        { key: 'renorys', label: 'Governed by RENORYS', value: dash.governed, color: GOVERNED },
        { key: 'entra', label: 'Entra only', value: dash.entra, color: ENTRA },
      ]
    : []
  const activityBars: Bar[] = dash
    ? ACTIVITY.filter((a) => si || !a.signIn).map((a) => ({
        key: a.key,
        label: a.label(threshold),
        value: dash.activity[a.key as keyof typeof dash.activity],
        color: a.color,
      }))
    : []
  const renewBars: Bar[] = dash ? RENEWALS.map((r) => ({ key: r.key, label: r.label, value: dash.renewal[r.key as keyof typeof dash.renewal], color: r.color })) : []
  const pages = rows ? Math.max(1, Math.ceil(rows.total / PAGE)) : 1
  const inactiveSeries = trends?.series[`inactive_${threshold}`] ?? []

  return (
    <div className="flex flex-col gap-4" data-testid="guest-report">
      {/* Shared filters: apply to every tile, chart, trend, the table and filtered exports. */}
      <div className="flex flex-wrap items-end gap-3 rounded-lg border border-border bg-card px-4 py-3" role="group" aria-label="Report filters">
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          Source
          <select
            className="h-8 min-w-[10rem] rounded-md border border-input bg-background px-2 text-sm text-foreground"
            value={source}
            onChange={(e) => {
              setSource(e.target.value as typeof source)
              setOffset(0)
            }}
            data-testid="guest-source"
          >
            <option value="">All guests</option>
            <option value="renorys">RENORYS governed</option>
            <option value="entra">Entra only</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          Account
          <select
            className="h-8 min-w-[8rem] rounded-md border border-input bg-background px-2 text-sm text-foreground"
            value={account}
            onChange={(e) => {
              setAccount(e.target.value as typeof account)
              setOffset(0)
            }}
            data-testid="guest-account"
          >
            <option value="">Any</option>
            <option value="enabled">Enabled</option>
            <option value="disabled">Disabled</option>
          </select>
        </label>
        <p className="min-w-[14rem] flex-1 text-xs text-muted-foreground">
          These filters apply to every tile, chart, trend, the table and filtered exports. Selecting a tile or chart segment narrows the table.
          {dash ? ` ${fmt(dash.disabled)} disabled ${dash.disabled === 1 ? 'account is' : 'accounts are'} included; disabled is reported separately from inactive.` : ''}
        </p>
        {(source || account || drill) && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setSource('')
              setAccount('')
              setDrill(null)
              setOffset(0)
            }}
          >
            Clear filters
          </Button>
        )}
      </div>

      {dash && !si && (
        <Alert data-testid="guest-signin-na">
          <AlertTitle>Guest sign-in data isn&apos;t available for this organisation</AlertTitle>
          <AlertDescription>
            It needs the AuditLog.Read.All permission and Microsoft Entra ID P1 or P2. Until then sign-in figures are hidden, no guest is counted
            as inactive, and the rest of this report works as normal.
          </AlertDescription>
        </Alert>
      )}

      <ActionError message={error} />

      <section aria-label="Summary" className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {tiles.map((t) => {
          const on = drill?.value === `tile:${t.key}`
          const off = t.value === null
          return (
            <button
              key={t.key}
              type="button"
              aria-pressed={on}
              disabled={off}
              onClick={() => pick('tile', t.key, t.label)}
              className={cn(
                'flex min-w-0 flex-col gap-1 rounded-lg border bg-card px-4 py-3 text-left shadow-xs enabled:hover:border-primary/50 disabled:cursor-default',
                on ? 'border-primary ring-1 ring-primary' : 'border-border/70',
              )}
              data-testid={`guest-tile-${t.key}`}
            >
              <span className="min-h-[2.5em] text-xs text-muted-foreground">{t.label}</span>
              <span
                className={cn('text-2xl leading-none font-semibold tabular-nums', off && 'text-muted-foreground')}
                style={t.color && t.value ? { color: t.color } : undefined}
              >
                {off ? '—' : fmt(t.value)}
              </span>
              <span className="line-clamp-2 text-xs text-muted-foreground" title={t.sub}>
                {t.sub}
              </span>
            </button>
          )
        })}
      </section>

      {dash && (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          <ChartCard title="Guest governance coverage" foot="Entra-only guests are reported here, never managed.">
            <Donut
              slices={coverage}
              total={total}
              totalLabel="Guests"
              selected={selectedOf('source')}
              onPick={(k, l) => pick('source', k, l)}
              label="Guests by source"
            />
          </ChartCard>
          <section aria-label="Guest sign-in activity" className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold">Guest sign-in activity</h2>
              <label className="flex items-center gap-2 text-xs text-muted-foreground">
                Inactivity threshold
                <select
                  className="h-7 rounded-md border border-input bg-background px-2 text-sm text-foreground"
                  value={threshold}
                  onChange={(e) => {
                    setThreshold(Number(e.target.value))
                    setOffset(0)
                    setDrill((d) => (d?.value.startsWith('act:') || d?.value === 'tile:inactive' ? null : d))
                  }}
                  data-testid="guest-threshold"
                >
                  {thresholds.map((t) => (
                    <option key={t} value={t}>
                      {t} days{t === defaultThreshold ? ' (default)' : ''}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <BarList bars={activityBars} total={total} selected={selectedOf('act')} onPick={(k, l) => pick('act', k, l)} />
            <p className="text-xs text-muted-foreground">
              From the last successful sign-in recorded in Microsoft Entra ID. Pending invitations, guests with no sign-in recorded and
              unavailable data are shown apart and never counted as inactive. The account creation date is never used as a sign-in.
              {!si && ' Sign-in data not available: only pending invitations are shown.'}
            </p>
          </section>
          <ChartCard title="Renewal status (RENORYS-governed guests)" foot="Entra-only guests have no RENORYS renewal and are not counted here.">
            <BarList bars={renewBars} selected={selectedOf('renew')} onPick={(k, l) => pick('renew', k, l)} />
          </ChartCard>
          <ChartCard title="Guest governance trend, last 12 months" foot="From the nightly counts kept for 12 months (counts only, no copies of records).">
            <Trend
              label={`Inactive guests and invalid or missing sponsors over the last 12 months`}
              empty="Trends build up from the first refresh: one point a day."
              series={[
                ...(si ? [{ key: 'inactive', label: `Inactive ${threshold}+ days`, color: BAD, points: inactiveSeries }] : []),
                { key: 'sponsors', label: 'Invalid or missing sponsors', color: '#257de0', points: trends?.series.sponsors_invalid ?? [] },
              ]}
            />
          </ChartCard>
          <ChartCard title="Guest compliance, last 12 months" foot="Kept nightly as percentages.">
            <Trend
              label="Governance coverage and valid sponsors over the last 12 months"
              unit="%"
              empty="Trends build up from the first refresh: one point a day."
              series={[
                { key: 'coverage', label: 'Governance coverage (of all guests)', color: GOVERNED, points: trends?.series.coverage_pct ?? [] },
                { key: 'sponsors', label: 'Valid sponsors (of governed guests)', color: GOOD, points: trends?.series.sponsors_valid_pct ?? [] },
              ]}
            />
          </ChartCard>
        </div>
      )}

      <div className="flex flex-col gap-4 xl:flex-row xl:items-start">
        <section aria-label="Guests" className="min-w-0 flex-[3] rounded-lg border border-border bg-card">
          <div className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-3">
            <div className="relative min-w-[14rem] flex-1">
              <Search className="absolute top-2 left-2.5 size-4 text-muted-foreground" aria-hidden />
              <Input
                value={q}
                onChange={(e) => {
                  setQ(e.target.value)
                  setOffset(0)
                }}
                placeholder="Search name, email, organisation or sponsor"
                className="h-8 pl-8"
                aria-label="Search guests"
                data-testid="guest-search"
              />
            </div>
            {drill && (
              <Button variant="outline" size="sm" className="h-8 gap-1" onClick={() => setDrill(null)} data-testid="guest-drill">
                {drill.label} <X className="size-3.5" aria-hidden />
                <span className="sr-only">Remove this filter</span>
              </Button>
            )}
            <DropdownMenu>
              <DropdownMenuTrigger render={<Button variant="outline" size="sm" className="h-8 gap-1.5" data-testid="guest-columns" />}>
                <Columns3 className="size-3.5" aria-hidden /> Columns ({shownCols.length})
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="max-h-80 w-64 overflow-y-auto">
                {columns.map((c) => (
                  <DropdownMenuCheckboxItem
                    key={c.key}
                    checked={visible.includes(c.key)}
                    disabled={c.key === 'displayName'}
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
              <DropdownMenuTrigger render={<Button variant="outline" size="sm" className="h-8 gap-1.5" disabled={!!busy} data-testid="guest-export" />}>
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
                  <DropdownMenuLabel>Complete report ({!source && !account ? fmt(total) : 'all guests'}, ignores filters)</DropdownMenuLabel>
                  <DropdownMenuItem onClick={() => exportAs('csv', 'all')}>CSV, all columns</DropdownMenuItem>
                  <DropdownMenuItem onClick={() => exportAs('xlsx', 'all')}>Excel, all columns, with summary and 12-month trend sheets</DropdownMenuItem>
                </DropdownMenuGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
          {note && <p className="border-b border-border px-4 py-2 text-xs text-muted-foreground" role="status">{note}</p>}
          <p className="px-4 pt-2 text-xs text-muted-foreground">
            Select a row for details. Select a sortable heading to sort. Workspaces: those registered in RENORYS, each counted once; open a row for how the guest reaches them.
          </p>
          {loading && !rows ? (
            <div className="p-4">
              <LoadingRows rows={6} />
            </div>
          ) : (
            <Table data-testid="guest-table">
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
                      No guests match these filters.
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
                    data-testid="guest-row"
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
          <GuestPanel
            row={selected}
            threshold={threshold}
            onClose={() => setSelected(null)}
            onOpen={() => navigate(selected.source === 'renorys' ? 'guest-users' : 'guest-access')}
            onAudit={() => navigate('audit')}
          />
        )}
      </div>
    </div>
  )
}

function GuestPanel({
  row: r,
  threshold,
  onClose,
  onOpen,
  onAudit,
}: {
  row: GuestRow
  threshold: number
  onClose: () => void
  onOpen: () => void
  onAudit: () => void
}) {
  const governed = r.source === 'renorys'
  const signIn =
    r.signInData === 'not_available'
      ? 'Not available'
      : r.lastSignIn
        ? formatWhen(r.lastSignIn, false)
        : r.activity === 'pending'
          ? 'None: invitation not yet accepted'
          : 'None recorded'
  const sections: { title: string; items: [string, React.ReactNode][] }[] = [
    {
      title: 'Summary',
      items: [
        ['Email', r.mail ?? '—'],
        ['Organisation', r.company ?? '—'],
        ['Domain', r.domain ?? '—'],
        ['Source', governed ? 'Governed by RENORYS' : 'Entra only (reported, not managed)'],
        ['Account', r.disabled ? 'Disabled' : 'Enabled'],
        ['Invitation', r.invitation ?? '—'],
        ['Account created', formatWhen(r.createdAt, false)],
      ],
    },
    {
      title: 'Sign-in',
      items: [
        ['Activity', `${r.activityLabel}${r.activity === 'inactive' ? ` (threshold ${threshold} days)` : ''}`],
        ['Last successful sign-in', signIn],
        ['Checked', formatWhen(r.signInCheckedAt)],
      ],
    },
    governed
      ? {
          title: 'Sponsors',
          items: [
            ['Primary', r.primarySponsor ?? 'None'],
            ['Secondary', r.secondarySponsor ?? 'None'],
            ['Validity', r.sponsorLabel],
            ...(r.sponsors ? ([['Each sponsor', <PeopleValidity key="people" people={r.sponsors} />]] as [string, React.ReactNode][]) : []),
          ],
        }
      : { title: 'Sponsors', items: [['In Entra ID', r.entraSponsors.length ? r.entraSponsors.join('; ') : 'None recorded']] },
    {
      title: 'Renewal',
      items: governed
        ? [
            ['Status', r.renewalLabel],
            ['Due', formatWhen(r.renewalDue, false)],
          ]
        : [['Status', 'Not managed by RENORYS']],
    },
  ]
  return (
    <aside aria-label="Guest details" className="flex flex-[2] flex-col gap-3 rounded-lg border border-border bg-card p-4 text-sm xl:sticky xl:top-4 xl:max-w-md" data-testid="guest-panel">
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 flex-col gap-0.5">
          <strong className="text-base">{r.displayName ?? '—'}</strong>
          {r.mail && <span className="truncate text-xs text-muted-foreground">{r.mail}</span>}
        </div>
        <Button variant="outline" size="icon-sm" onClick={onClose} aria-label="Close details">
          <X className="size-4" aria-hidden />
        </Button>
      </div>
      <p className={cn('rounded-md px-3 py-2 text-xs', governed ? 'bg-primary/5 text-foreground' : 'bg-warning-muted text-warning-foreground')}>
        {governed
          ? `Refreshed ${formatWhen(r.rowRefreshedAt)} from RENORYS records and Microsoft Entra ID. Opening this panel makes no Microsoft 365 call.`
          : 'Entra only: RENORYS reports this guest but doesn’t manage it. It has no RENORYS sponsors or renewal.'}
      </p>
      {sections.map((s) => (
        <div key={s.title} className="flex flex-col gap-1.5 border-t border-border pt-2.5">
          <span className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{s.title}</span>
          {s.items.map(([k, v]) => (
            <div key={k} className="grid grid-cols-[9.5rem_minmax(0,1fr)] gap-2">
              <span className="text-muted-foreground">{k}</span>
              <span className="break-words">{v}</span>
            </div>
          ))}
        </div>
      ))}
      <div className="flex flex-col gap-1.5 border-t border-border pt-2.5">
        <span className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">Workspace access</span>
        {r.workspaces === undefined ? (
          <span className="text-muted-foreground">{fmt(r.knownWorkspaces)} known to RENORYS</span>
        ) : r.workspaces.length === 0 ? (
          <span className="text-muted-foreground">None known to RENORYS</span>
        ) : (
          <ul className="flex flex-col gap-1">
            {r.workspaces.map((w) => (
              <li key={w.id} className="flex flex-col gap-0.5">
                <span className="flex justify-between gap-2">
                  <span className="truncate">{w.name ?? w.id}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">{[w.type, w.classification].filter(Boolean).join(' · ')}</span>
                </span>
                <AccessPaths paths={w.paths} />
              </li>
            ))}
          </ul>
        )}
        {r.workspaceCoverage && <CoverageNote text={r.workspaceCoverage} />}
      </div>
      <div className="flex flex-wrap gap-2 border-t border-border pt-3">
        <Button variant="outline" size="sm" onClick={onOpen}>
          {governed ? 'Open in Guest Users' : 'Open in Guest Access'}
        </Button>
        <Button variant="outline" size="sm" onClick={onAudit}>
          Audit
        </Button>
      </div>
    </aside>
  )
}
