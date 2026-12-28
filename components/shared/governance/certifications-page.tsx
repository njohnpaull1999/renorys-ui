'use client'

/**
 * Certifications (both themes): governance oversight of the Workspace Renewal &
 * Recertification. Every workspace the person is accountable for
 * (administrators: all), when it is next due, its state and its history.
 *
 * Nothing is certified on this page (one process, 26 Dec 2026): Review & Renew
 * opens the full workspace renewal, whose Business Owner, membership and
 * classification checks can't be skipped. Business Owners (and named
 * reviewers) complete it; administrators have oversight only.
 */

import { Fragment, useEffect, useMemo, useState } from 'react'
import { ClipboardCheck, ExternalLink } from 'lucide-react'

import { useShellNavigation } from '@/components/app-shell/app-shell'
import { openDetail } from '@/lib/lifecycle-target'
import { loadListState, saveListState } from '@/lib/list-state'
import { takeViewFilter } from '@/lib/view-filter'

import { cn } from '@/lib/utils'
import type { Sensitivity } from '@/lib/api/types'

import { getCertifications, type CertificationItem, type CertificationState } from '@/lib/api/governance'
import { Button } from '@/components/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { CountTabs, ExportButton, ListSearch } from '@/components/shared/list-page'
import { StatusIndicator, type Tone } from '@/components/shared/status'
import { SensitivityBadge } from '@/components/shared/status-badge'
import { useOpenWorkspace } from '@/components/shared/workspace-navigation'
import {
  EmptyNote,
  Figure,
  GovernancePage,
  LoadingRows,
  RefreshButton,
  WithTip,
  formatWhen,
  shortUpn,
  useLoad,
} from '@/components/shared/governance/kit-page'

type Tab = 'attention' | 'mine' | 'Certified' | 'first' | 'all'
const TAB_IDS: readonly Tab[] = ['attention', 'mine', 'Certified', 'first', 'all']
type SortKey = 'classification' | 'due'

const tone: Record<CertificationState, Tone> = {
  Overdue: 'danger',
  'Remediation outstanding': 'warning',
  'Certification required – Classification changed': 'warning',
  Due: 'warning',
  Upcoming: 'info',
  'Awaiting first certification': 'neutral',
  'Not scheduled': 'neutral',
  Certified: 'success',
}

/** Not needing anyone's action now: outside Needs attention. */
const CALM = new Set<CertificationState>(['Certified', 'Not scheduled', 'Awaiting first certification'])

/** Classifications from least to most restricted: the classification sort and the filter follow it. */
const CLASSIFICATIONS: Sensitivity[] = ['Internal', 'Confidential', 'External Limited', 'Strictly Confidential']
const rank = (s: string) => {
  const i = CLASSIFICATIONS.indexOf(s as Sensitivity)
  return i < 0 ? CLASSIFICATIONS.length : i
}
/** No date sorts last either way: it isn't scheduled. */
const daysOf = (r: CertificationItem, desc: boolean) =>
  r.certificationDays ?? (desc ? Number.NEGATIVE_INFINITY : Number.POSITIVE_INFINITY)

const selectClass =
  'h-9 rounded-lg border border-input bg-card px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50'

function SortableHead({
  label,
  id,
  sort,
  desc,
  onSort,
  className,
}: {
  label: string
  id: SortKey
  sort: SortKey | null
  desc: boolean
  onSort: (id: SortKey) => void
  className?: string
}) {
  const active = sort === id
  return (
    <TableHead aria-sort={active ? (desc ? 'descending' : 'ascending') : undefined} className={cn('whitespace-nowrap', className)}>
      <button
        type="button"
        className="inline-flex items-center gap-1 hover:text-foreground"
        onClick={() => onSort(id)}
        data-testid={`certifications-sort-${id}`}
      >
        {label}
        <span aria-hidden className="text-xs">{active ? (desc ? '▼' : '▲') : '↕'}</span>
      </button>
    </TableHead>
  )
}

function dueText(r: CertificationItem): string {
  if (!r.certificationDue) return 'Not scheduled'
  const d = r.certificationDays
  if (d == null) return r.certificationDue
  if (d < 0) return `${r.certificationDue} (${-d} day${d === -1 ? '' : 's'} overdue)`
  return `${r.certificationDue} (in ${d} day${d === 1 ? '' : 's'})`
}

function scope(r: CertificationItem): string[] {
  const out: string[] = [`${r.memberCount} member${r.memberCount === 1 ? '' : 's'}`]
  if (r.groups != null) out.push(`${r.groups} group${r.groups === 1 ? '' : 's'} with access`)
  if (r.uniquePermissions != null) out.push(`${r.uniquePermissions} item${r.uniquePermissions === 1 ? '' : 's'} with unique permissions`)
  if (r.guests) out.push(`${r.guests} guest${r.guests === 1 ? '' : 's'}`)
  if (r.accessGrantedSinceCertified) out.push(`${r.accessGrantedSinceCertified} access request${r.accessGrantedSinceCertified === 1 ? '' : 's'} granted since last certified`)
  if (r.scannedAt == null) out.push('permissions not scanned yet')
  return out
}

function HistoryRows({ item }: { item: CertificationItem }) {
  if (item.history.length === 0) return <p className="text-xs text-muted-foreground">Never reviewed.</p>
  return (
    <ul className="flex flex-col gap-1 text-xs" data-testid="certification-history">
      {item.history.map((h) => (
        <li key={h.id} className="[overflow-wrap:anywhere]">
          <span className="font-medium text-foreground">{h.outcome}</span> · {shortUpn(h.reviewer)} ·{' '}
          {formatWhen(h.completedAt)}
          {h.certifiedUntil ? ` · next due ${h.certifiedUntil}` : ''}
          {h.notes && <span className="block text-muted-foreground">{h.notes}</span>}
        </li>
      ))}
    </ul>
  )
}

export function CertificationsPage() {
  const openWorkspace = useOpenWorkspace()
  const navigate = useShellNavigation()
  const { data, error, loading, reload } = useLoad(getCertifications)
  // Opened from Home's "Workspace Renewal & Recertification due": the rows that figure counts.
  // A Home figure's filter wins; otherwise the tab, filter and search this list had before (Back from a renewal).
  const [kept] = useState(() => loadListState('certifications'))
  const [tab, setTab] = useState<Tab>(() =>
    takeViewFilter('certifications', TAB_IDS, TAB_IDS.includes(kept.tab as Tab) ? (kept.tab as Tab) : 'attention'),
  )
  const [query, setQuery] = useState(() => kept.q ?? '')
  const [open, setOpen] = useState<string | null>(null)
  const [classification, setClassification] = useState<string>(() => kept.classification ?? '')
  // No sort chosen: the service's order (what needs attention first, then by date).
  const [sort, setSort] = useState<SortKey | null>(null)
  const [desc, setDesc] = useState(false)
  useEffect(() => saveListState('certifications', { tab, q: query, classification }), [tab, query, classification])
  const items = useMemo(() => data?.items ?? [], [data])
  const attention = items.filter((i) => !CALM.has(i.state))
  const first = items.filter((i) => i.state === 'Awaiting first certification')
  const mine = items.filter((i) => i.dueForMe)
  const shown = useMemo(() => {
    const base =
      tab === 'attention'
        ? items.filter((i) => !CALM.has(i.state))
        : tab === 'mine'
          ? items.filter((i) => i.dueForMe)
          : tab === 'Certified'
          ? items.filter((i) => i.state === 'Certified')
          : tab === 'first'
            ? items.filter((i) => i.state === 'Awaiting first certification')
            : items
    const q = query.trim().toLowerCase()
    const filtered = base
      .filter((i) => !classification || i.sensitivity === classification)
      .filter((i) => !q || `${i.workspaceTitle} ${i.workspaceName} ${i.owners.join(' ')}`.toLowerCase().includes(q))
    if (!sort) return filtered
    const dir = desc ? -1 : 1
    const byDue = (a: CertificationItem, b: CertificationItem) => daysOf(a, desc) - daysOf(b, desc)
    return [...filtered].sort((a, b) => {
      const primary = sort === 'classification' ? rank(a.sensitivity) - rank(b.sensitivity) : byDue(a, b)
      if (primary) return primary * dir
      // Within a classification, the nearest date first; then by name.
      const next = sort === 'classification' ? byDue(a, b) : 0
      return next || (a.workspaceTitle || a.workspaceName).localeCompare(b.workspaceTitle || b.workspaceName)
    })
  }, [items, tab, query, classification, sort, desc])
  const onSort = (id: SortKey) => {
    if (sort === id) setDesc((d) => !d)
    else {
      setSort(id)
      setDesc(false)
    }
  }
  const months = data?.intervalMonths

  return (
    <GovernancePage
      title="Certifications"
      description="Oversight of each workspace’s Renewal & Recertification: when it is next due, by whom, and what was decided before. A workspace is certified only by completing its renewal (Review & Renew)."
      actions={
        <>
          <ExportButton
            filename="certifications.csv"
            header={['Workspace', 'Sensitivity', 'Certified every (months)', 'Primary owner', 'Secondary owner', 'State', 'Due', 'Last certified', 'Certified by', 'Last outcome']}
            rows={items.map((i) => [
              i.workspaceName,
              i.sensitivity,
              i.intervalMonths != null ? String(i.intervalMonths) : '',
              i.primaryOwner ?? '',
              i.secondaryOwner ?? '',
              i.state,
              i.certificationDue ?? '',
              i.lastCertifiedAt ?? '',
              i.certifiedBy ?? '',
              i.lastOutcome ?? '',
            ])}
          />
          <RefreshButton onClick={reload} loading={loading} />
        </>
      }
      error={error}
      testId="certifications-page"
    >
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Figure
          label="Needs certification"
          value={data ? data.needsCertification : null}
          tone="governance"
          tip={`Overdue, or due within ${data?.windowDays ?? 30} days. The sidebar badge counts the same.`}
        />
        <Figure label="Overdue" value={data ? data.summary.Overdue : null} tone="danger" />
        <Figure
          label="Remediation outstanding"
          value={data ? data.summary['Remediation outstanding'] : null}
          tip="A review recorded before 26 Dec 2026 asked for changes or was escalated. It isn’t certified until its Business Owners complete the renewal."
        />
        <Figure
          label="Awaiting first certification"
          value={data ? (data.summary['Awaiting first certification'] ?? 0) : null}
          tip="Never certified yet. The first date was set when the workspace was created; it isn’t overdue before then."
        />
        <Figure label="Certified" value={data ? data.summary.Certified : null} tip="Renewed in full at least once." />
      </div>
      {months && (
        <p className="text-xs text-muted-foreground" data-testid="certification-intervals">
          Certified every{' '}
          {Object.entries(months)
            .map(([k, v]) => `${v} months (${k})`)
            .join(', ')}
          . Administrators change these on Settings.
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <CountTabs<Tab>
          label="Certification state"
          value={tab}
          onChange={setTab}
          tabs={[
            // Renewal work only. "Needs attention" means new governance findings (Access Reviews, 28 Dec 2026).
            { id: 'attention', label: 'Renewal required', count: attention.length, tone: 'warning' },
            { id: 'mine', label: 'Due for me', count: mine.length, tone: 'warning' },
            { id: 'Certified', label: 'Certified', count: items.filter((i) => i.state === 'Certified').length },
            { id: 'first', label: 'Awaiting first certification', count: first.length },
            { id: 'all', label: 'All', count: items.length },
          ]}
        />
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Classification"
            data-testid="certifications-classification"
            className={selectClass}
            value={classification}
            onChange={(e) => setClassification(e.target.value)}
          >
            <option value="">All classifications</option>
            {CLASSIFICATIONS.map((c) => (
              <option key={c} value={c}>
                {c} ({items.filter((i) => i.sensitivity === c).length})
              </option>
            ))}
          </select>
          <ListSearch value={query} onChange={setQuery} label="Search certifications" />
        </div>
      </div>
      {loading && !data && <LoadingRows rows={4} />}
      {data && shown.length === 0 && (
        <EmptyNote>
          {items.length === 0 ? 'You aren’t accountable for any workspace’s certification.' : 'Nothing here.'}
        </EmptyNote>
      )}
      {shown.length > 0 && (
        <div className="overflow-x-auto rounded-lg border border-border/70 bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Workspace</TableHead>
                <SortableHead label="Classification" id="classification" sort={sort} desc={desc} onSort={onSort} className="hidden sm:table-cell" />
                <TableHead>State</TableHead>
                <SortableHead label="Due" id="due" sort={sort} desc={desc} onSort={onSort} className="hidden md:table-cell" />
                <TableHead className="hidden lg:table-cell">Owners</TableHead>
                <TableHead className="hidden lg:table-cell">Last certified</TableHead>
                <TableHead className="text-right">
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {shown.map((r) => (
                <Fragment key={r.workspaceId}>
                  <TableRow data-testid="certification-row">
                    <TableCell>
                      <span className="block max-w-[14rem] truncate font-medium lg:max-w-xs" title={r.workspaceName}>
                        {r.workspaceTitle || r.workspaceName}
                      </span>
                    </TableCell>
                    <TableCell className="hidden sm:table-cell" data-testid="certification-classification">
                      <SensitivityBadge sensitivity={r.sensitivity as Sensitivity} compact />
                      {r.intervalMonths != null && (
                        <span className="mt-1 block text-xs text-muted-foreground" data-testid="certification-frequency">
                          Every {r.intervalMonths} month{r.intervalMonths === 1 ? '' : 's'}
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="max-w-[10rem] whitespace-normal [&_span]:whitespace-normal [&_span]:leading-tight">
                      {r.lastNotes && r.state === 'Remediation outstanding' ? (
                        <WithTip tip={`${r.lastOutcome}: ${r.lastNotes}`}>
                          <StatusIndicator tone={tone[r.state]}>{r.state}</StatusIndicator>
                        </WithTip>
                      ) : (
                        <StatusIndicator tone={tone[r.state]}>{r.state}</StatusIndicator>
                      )}
                    </TableCell>
                    <TableCell className="hidden tabular-nums md:table-cell" title={dueText(r)}>
                      {r.certificationDue ? (
                        <>
                          <span className="block">{r.certificationDue}</span>
                          {r.certificationDays != null && (
                            <span className={cn('block text-xs', r.certificationDays < 0 ? 'text-destructive' : 'text-muted-foreground')}>
                              {dueText(r).slice(r.certificationDue.length).trim().replace(/^\(|\)$/g, '')}
                            </span>
                          )}
                        </>
                      ) : (
                        dueText(r)
                      )}
                    </TableCell>
                    <TableCell className="hidden lg:table-cell">
                      <span className="block max-w-[12rem] truncate" title={r.owners.join(', ')}>
                        {shortUpn(r.primaryOwner)}
                        {r.secondaryOwner ? `, ${shortUpn(r.secondaryOwner)}` : ''}
                      </span>
                    </TableCell>
                    <TableCell className="hidden lg:table-cell">
                      {r.lastCertifiedAt ? `${formatWhen(r.lastCertifiedAt, false)} · ${shortUpn(r.certifiedBy)}` : 'Never'}
                    </TableCell>
                    <TableCell className="text-right whitespace-nowrap">
                      <Button variant="ghost" size="sm" onClick={() => setOpen(open === r.workspaceId ? null : r.workspaceId)}
                              aria-expanded={open === r.workspaceId}>
                        Details
                      </Button>
                      {!r.canCertify && r.oversight && (
                        <span className="text-muted-foreground text-xs" data-testid="oversight"
                              title="Visible for oversight. The Business Owners or reviewers renew it.">
                          Oversight
                        </span>
                      )}
                      {r.canCertify && (
                        <Button size="sm" variant={r.needsCertification ? 'default' : 'outline'}
                                onClick={() => openDetail(navigate, 'workspace-renewal', r.workspaceId, { view: 'certifications', label: 'Certifications', section: 'SharePoint & Teams Governance' })}
                                data-testid="certify" title="Open the full workspace renewal">
                          <ClipboardCheck className="size-4" /> Review &amp; Renew
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                  {open === r.workspaceId && (
                    <TableRow className="hover:bg-transparent">
                      <TableCell colSpan={7} className="whitespace-normal">
                        <div className="flex max-w-3xl flex-col gap-3">
                          <div>
                            <span className="text-xs font-medium text-foreground">What the review covers</span>
                            <p className="text-xs text-muted-foreground">{scope(r).join(' · ')}</p>
                          </div>
                          {r.signOffBlock && (
                            <p className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive">
                              {r.signOffBlock}
                            </p>
                          )}
                          <div>
                            <span className="text-xs font-medium text-foreground">Certification history</span>
                            <HistoryRows item={r} />
                          </div>
                          <div>
                            <Button variant="outline" size="sm" onClick={() => openWorkspace(r.workspaceId)}>
                              <ExternalLink className="size-4" /> Open the workspace to change access
                            </Button>
                          </div>
                        </div>
                      </TableCell>
                    </TableRow>
                  )}
                </Fragment>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </GovernancePage>
  )
}
