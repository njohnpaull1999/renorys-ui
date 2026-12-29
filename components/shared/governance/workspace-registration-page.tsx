'use client'

/**
 * Workspace Registration (both themes): Workspace Governance covers registered
 * workspaces only. RENORYS's own workspaces are in it automatically; an
 * administrator adds existing SharePoint sites and Teams here, one by URL or
 * ID or many from a CSV. Registering validates the site and reads its owners
 * and members; it changes no permission and applies no policy (the site is
 * "Registered only" until the enrolment workflow brings it in).
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import { ExternalLink, FileUp, Loader2, Plus } from 'lucide-react'

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { DataTable, type DataTableColumn } from '@/components/shared/data-table'
import { Panel } from '@/components/shared/panel'
import { Stat } from '@/components/shared/stat'
import { ToneBadge, type Tone } from '@/components/shared/status'
import type { Navigate } from '@/components/shared/views'
import { ProductChip, workspacesChanged } from '@/components/shared/my-workspaces/inventory'
import { ApiError, isApiConfigured } from '@/lib/api/client'
import { getDivisions } from '@/lib/api/client'
import type { Division } from '@/lib/api/types'
import {
  GOVERNANCE_LABELS,
  listRegistrations,
  registerWorkspace,
  registerWorkspaces,
  unregisterWorkspace,
  type BulkRegistration,
  type GovernanceStatus,
  type RegisteredSite,
  type RegistrationHistoryEntry,
  type RegistrationResult,
  type RegistrationStatus,
  type Registrations,
} from '@/lib/api/my-workspaces'

const STATUS: Record<RegistrationStatus, { label: string; tone: Tone }> = {
  registered: { label: 'Registered', tone: 'success' },
  duplicate: { label: 'Already registered', tone: 'neutral' },
  'already-managed': { label: 'Already managed', tone: 'info' },
  'not-found': { label: 'Not found', tone: 'warning' },
  invalid: { label: 'Not valid', tone: 'warning' },
  failed: { label: 'Failed', tone: 'danger' },
  removed: { label: 'Removed', tone: 'neutral' },
}
const GOVERNANCE_TONE: Record<GovernanceStatus, Tone> = { managed: 'success', 'not-managed': 'neutral', pending: 'info' }

function when(iso: string | null | undefined) {
  if (!iso) return '—'
  const d = new Date(iso)
  return Number.isNaN(d.getTime())
    ? '—'
    : d.toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}

const message = (e: unknown, fallback: string) => (e instanceof ApiError ? e.message : fallback)

function StatusBadge({ status }: { status: RegistrationStatus }) {
  return <ToneBadge tone={STATUS[status].tone}>{STATUS[status].label}</ToneBadge>
}

function SiteCell({ name, url, fallback }: { name: string | null; url: string | null; fallback?: string }) {
  return (
    <div className="flex min-w-0 max-w-[14rem] flex-col xl:max-w-[18rem]">
      <span className="truncate font-medium text-foreground">{name ?? fallback ?? '—'}</span>
      {url && <span className="truncate text-xs text-muted-foreground">{url}</span>}
    </div>
  )
}

const RESULT_COLUMNS: DataTableColumn<RegistrationResult>[] = [
  { id: 'site', header: 'Site or Team', cell: (r) => <SiteCell name={r.name} url={r.url} fallback={r.input} /> },
  { id: 'status', header: 'Result', cell: (r) => <StatusBadge status={r.status} /> },
  { id: 'message', header: 'Details', cell: (r) => <span className="text-xs text-muted-foreground">{r.message ?? '—'}</span> },
]

export function WorkspaceRegistrationPage(_props: { navigate: Navigate }) {
  const [data, setData] = useState<Registrations | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [denied, setDenied] = useState(false)
  const [ref, setRef] = useState('')
  const [division, setDivision] = useState('')
  /** Active Taxonomy divisions: registration is a new assignment. */
  const [divisions, setDivisions] = useState<Division[]>([])
  useEffect(() => {
    const controller = new AbortController()
    getDivisions(controller.signal)
      .then(setDivisions)
      .catch(() => undefined)
    return () => controller.abort()
  }, [])
  const [busy, setBusy] = useState(false)
  const [single, setSingle] = useState<RegistrationResult | null>(null)
  const [bulk, setBulk] = useState<BulkRegistration | null>(null)
  const [bulkBusy, setBulkBusy] = useState(false)
  const [removing, setRemoving] = useState<string | null>(null)
  const file = useRef<HTMLInputElement>(null)

  const load = useCallback((signal?: AbortSignal) => {
    if (!isApiConfigured) return
    listRegistrations(signal)
      .then((r) => {
        setData(r)
        setError(null)
      })
      .catch((e) => {
        if (signal?.aborted) return
        if (e instanceof ApiError && e.status === 403) setDenied(true)
        else setError(message(e, 'The registered workspaces couldn’t be loaded.'))
      })
  }, [])

  useEffect(() => {
    const ctrl = new AbortController()
    load(ctrl.signal)
    return () => ctrl.abort()
  }, [load])

  const changed = () => {
    load()
    workspacesChanged()
  }

  const registerOne = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!ref.trim()) return
    setBusy(true)
    setSingle(null)
    try {
      const r = await registerWorkspace(ref.trim(), division || undefined)
      setSingle(r)
      if (r.status === 'registered') setRef('')
      changed()
    } catch (err) {
      setError(message(err, 'The site couldn’t be registered.'))
    } finally {
      setBusy(false)
    }
  }

  const registerCsv = async (f: File) => {
    setBulkBusy(true)
    setBulk(null)
    try {
      setBulk(await registerWorkspaces(await f.text()))
      changed()
    } catch (err) {
      setError(message(err, 'The CSV couldn’t be registered.'))
    } finally {
      setBulkBusy(false)
      if (file.current) file.current.value = ''
    }
  }

  const remove = async (site: RegisteredSite) => {
    setRemoving(site.siteId)
    try {
      await unregisterWorkspace(site.siteId)
      changed()
    } catch (err) {
      setError(message(err, 'The registration couldn’t be removed.'))
    } finally {
      setRemoving(null)
    }
  }

  const siteColumns: DataTableColumn<RegisteredSite>[] = [
    {
      id: 'name',
      header: 'Site or Team',
      cell: (s) => (
        <div className="flex items-center gap-2">
          <ProductChip item={s} size="sm" />
          <SiteCell name={s.name} url={s.url} />
        </div>
      ),
      sortValue: (s) => s.name.toLowerCase(),
    },
    {
      id: 'governance',
      header: 'Governance',
      cell: (s) => (
        <div className="flex flex-col items-start gap-0.5">
          <ToneBadge tone={GOVERNANCE_TONE[s.governanceStatus]}>{GOVERNANCE_LABELS[s.governanceStatus]}</ToneBadge>
          {s.division && (
            <span className="text-xs text-muted-foreground" title="Its delegated approvers cover this site">
              Division {s.division}
            </span>
          )}
        </div>
      ),
    },
    {
      id: 'people',
      header: 'Owners / Members',
      className: 'whitespace-nowrap',
      cell: (s) =>
        s.permissionStatus === 'verified' || s.owners + s.members > 0 ? (
          <span className="tabular-nums">
            {s.owners} / {s.members}
          </span>
        ) : (
          <span className="text-xs text-muted-foreground">Being read</span>
        ),
    },
    {
      id: 'registered',
      header: 'Registered',
      cell: (s) => (
        <div className="flex max-w-[11rem] flex-col text-xs whitespace-nowrap">
          <span title={when(s.registeredAt)}>{when(s.registeredAt).split(',')[0]}</span>
          <span className="truncate text-muted-foreground" title={s.registeredBy ?? undefined}>
            {s.registeredBy?.split('@')[0] ?? '—'}
          </span>
        </div>
      ),
      sortValue: (s) => s.registeredAt ?? '',
    },
    {
      id: 'actions',
      header: <span className="sr-only">Actions</span>,
      align: 'end',
      pinned: 'end',
      cell: (s) => (
        <div className="flex items-center justify-end gap-1">
          <a
            href={s.url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center px-1 text-muted-foreground hover:text-foreground"
            aria-label={`Open ${s.name} in Microsoft 365`}
          >
            <ExternalLink className="size-4" aria-hidden />
          </a>
          {s.governanceStatus === 'not-managed' && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => remove(s)}
              disabled={removing === s.siteId}
              data-testid="registration-remove"
            >
              {removing === s.siteId && <Loader2 className="animate-spin" aria-hidden />}
              Remove
            </Button>
          )}
        </div>
      ),
    },
  ]

  const historyColumns: DataTableColumn<RegistrationHistoryEntry>[] = [
    { id: 'at', header: 'When', cell: (h) => <span className="text-xs">{when(h.at)}</span>, sortValue: (h) => h.at },
    { id: 'by', header: 'By', cell: (h) => <span className="text-xs">{h.by}</span> },
    { id: 'site', header: 'Site or Team', cell: (h) => <SiteCell name={h.name} url={h.url} fallback={h.input} /> },
    { id: 'status', header: 'Result', cell: (h) => <StatusBadge status={h.status} /> },
    {
      id: 'how',
      header: 'How',
      cell: (h) => <span className="text-xs text-muted-foreground">{h.batchId ? 'CSV' : 'Single'}</span>,
    },
  ]

  const stats = data?.stats

  return (
    <div className="flex w-full flex-1 flex-col gap-4 p-4 md:px-6 md:py-5">
      <div className="flex flex-col gap-1">
        <h1 className="text-[26px] leading-8 font-semibold tracking-tight text-foreground">Workspace Registration</h1>
        <p className="text-sm text-muted-foreground">
          Add existing SharePoint sites and Teams to Workspaces. Workspaces created through RENORYS are
          included automatically.
        </p>
      </div>

      {!isApiConfigured && (
        <Alert>
          <AlertTitle>No API configured</AlertTitle>
          <AlertDescription>Set NEXT_PUBLIC_POLARIS_API_URL to register workspaces.</AlertDescription>
        </Alert>
      )}
      {denied && (
        <Alert data-testid="registration-denied">
          <AlertTitle>Administrators only</AlertTitle>
          <AlertDescription>Only a Workspaces administrator can register workspaces.</AlertDescription>
        </Alert>
      )}
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {!denied && isApiConfigured && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="registration-stats">
            <Stat label="In Workspaces" value={stats ? stats.sites.toLocaleString() : '—'} hint="Registered workspaces" />
            <Stat label="Managed" value={stats ? stats.managed.toLocaleString() : '—'} hint="Created or governed" />
            <Stat
              label="Added by administrators"
              value={stats ? stats.registered.toLocaleString() : '—'}
              hint="Existing sites and Teams"
            />
            <Stat label="Teams" value={stats ? stats.teams.toLocaleString() : '—'} hint="A Team and its site are one" />
          </div>

          <div className="grid gap-4 xl:grid-cols-2">
            <Panel
              title="Add a site or Team"
              description="A site URL, a SharePoint site ID, or the ID of its Microsoft 365 group or Team."
            >
              <form className="flex flex-col gap-3" onSubmit={registerOne}>
                <div className="flex gap-2">
                  <Input
                    value={ref}
                    onChange={(e) => setRef(e.target.value)}
                    placeholder="https://contoso.sharepoint.com/sites/Finance"
                    aria-label="Site URL or resource ID"
                    data-testid="registration-ref"
                  />
                  <select
                    className="h-9 shrink-0 rounded-md border border-input bg-background px-2 text-sm"
                    value={division}
                    onChange={(e) => setDivision(e.target.value)}
                    aria-label="Division (optional)"
                    title="Optional: the division whose delegated approvers cover this site"
                    data-testid="registration-division"
                  >
                    <option value="">No division</option>
                    {divisions.map((d) => (
                      <option key={d.code} value={d.code}>
                        {d.label || `${d.name} (${d.code})`}
                      </option>
                    ))}
                  </select>
                  <Button type="submit" disabled={busy || !ref.trim()} data-testid="registration-add">
                    {busy ? <Loader2 className="animate-spin" aria-hidden /> : <Plus aria-hidden />}
                    Register
                  </Button>
                </div>
                {single && (
                  <div className="flex flex-col gap-1 text-sm" data-testid="registration-result">
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge status={single.status} />
                      <span className="font-medium">{single.name ?? single.input}</span>
                    </div>
                    {single.status === 'registered' && single.owners !== null && (
                      <span className="text-xs text-muted-foreground">
                        {single.owners} owner{single.owners === 1 ? '' : 's'} and {single.members} member
                        {single.members === 1 ? '' : 's'} read from Microsoft 365.
                      </span>
                    )}
                    {single.message && <span className="text-xs text-muted-foreground">{single.message}</span>}
                  </div>
                )}
                <p className="text-xs text-muted-foreground">
                  Registering doesn’t change the site’s permissions or apply any policy. Its owners approve access to it
                  and can ask for it to be enrolled. A division lets that division’s delegated approvers step in.
                </p>
              </form>
            </Panel>

            <Panel
              title="Add from CSV"
              description="One site per line: a column named url (or siteUrl, resourceId, id), otherwise the first column. An optional division column gives each site’s division code."
            >
              <div className="flex flex-col gap-3">
                <div className="flex items-center gap-2">
                  <input
                    ref={file}
                    type="file"
                    accept=".csv,text/csv,text/plain"
                    className="sr-only"
                    id="registration-csv"
                    data-testid="registration-csv"
                    onChange={(e) => {
                      const f = e.target.files?.[0]
                      if (f) void registerCsv(f)
                    }}
                  />
                  <Button variant="outline" onClick={() => file.current?.click()} disabled={bulkBusy}>
                    {bulkBusy ? <Loader2 className="animate-spin" aria-hidden /> : <FileUp aria-hidden />}
                    Choose CSV
                  </Button>
                  <span className="text-xs text-muted-foreground">Up to 1,000 sites. Duplicates are skipped.</span>
                </div>
                {bulk && (
                  <div className="flex flex-col gap-2" data-testid="registration-bulk-result">
                    <p className="text-sm">
                      {(Object.entries(bulk.summary) as [RegistrationStatus, number][])
                        .filter(([, n]) => n > 0)
                        .map(([s, n]) => `${n} ${STATUS[s].label.toLowerCase()}`)
                        .join(' · ') || 'No rows'}
                    </p>
                    <DataTable
                      ariaLabel="CSV results"
                      columns={RESULT_COLUMNS}
                      rows={bulk.results}
                      rowKey={(r) => `${r.input}|${r.siteId ?? ''}|${r.status}`}
                      pageSize={10}
                    />
                  </div>
                )}
              </div>
            </Panel>
          </div>

          <Panel
            title="Registered sites and Teams"
            description="Added by administrators. Owners and members are kept up to date for these sites only."
            flush
            testId="registration-sites"
          >
            <DataTable
              ariaLabel="Registered sites and Teams"
              columns={siteColumns}
              rows={data?.sites ?? []}
              rowKey={(s) => s.siteId}
              loading={data === null}
              rowTestId="registered-site-row"
              pageSize={25}
              empty="No existing sites or Teams are registered yet."
            />
          </Panel>

          <Panel title="Registration history" description="Every registration attempt and removal." flush>
            <DataTable
              ariaLabel="Registration history"
              columns={historyColumns}
              rows={data?.history ?? []}
              rowKey={(h) => h.id}
              loading={data === null}
              pageSize={10}
              empty="Nothing registered yet."
            />
          </Panel>
        </>
      )}
    </div>
  )
}
