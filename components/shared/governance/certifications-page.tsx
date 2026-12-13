'use client'

/**
 * Certifications (both themes): every workspace the person is accountable for
 * (administrators: all), when its certification is due, and its history. A
 * certification is a clean access review: the owner, a named reviewer or a
 * governance administrator confirms who has access (including nested groups,
 * unique permissions and access granted through requests) and the next date
 * is set by the workspace's sensitivity. While remediation asked for at the
 * last review is outstanding, it isn't renewed.
 */

import { Fragment, useMemo, useState } from 'react'
import { ClipboardCheck, ExternalLink } from 'lucide-react'

import { getCertifications, type CertificationItem, type CertificationState } from '@/lib/api/governance'
import { Button } from '@/components/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { CountTabs, ExportButton, ListSearch } from '@/components/shared/list-page'
import { StatusIndicator, type Tone } from '@/components/shared/status'
import { useOpenWorkspace } from '@/components/shared/workspace-navigation'
import { SignOffDialog } from '@/components/shared/governance/access-reviews-page'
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

type Tab = 'attention' | 'Certified' | 'all'

const tone: Record<CertificationState, Tone> = {
  Overdue: 'danger',
  'Remediation outstanding': 'warning',
  Due: 'warning',
  'Not scheduled': 'neutral',
  Certified: 'success',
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
  const { data, error, loading, reload } = useLoad(getCertifications)
  const [tab, setTab] = useState<Tab>('attention')
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  const [certifying, setCertifying] = useState<CertificationItem | null>(null)
  const items = useMemo(() => data?.items ?? [], [data])
  const attention = items.filter((i) => i.state !== 'Certified' && i.state !== 'Not scheduled')
  const shown = useMemo(() => {
    const base = tab === 'attention' ? attention : tab === 'Certified' ? items.filter((i) => i.state === 'Certified') : items
    const q = query.trim().toLowerCase()
    return q
      ? base.filter((i) => `${i.workspaceTitle} ${i.workspaceName} ${i.owners.join(' ')}`.toLowerCase().includes(q))
      : base
  }, [items, attention, tab, query])
  const months = data?.intervalMonths

  return (
    <GovernancePage
      title="Certifications"
      description="When each workspace’s access must next be confirmed, by whom, and what was decided before. Certifying is an access review signed off as clean."
      actions={
        <>
          <ExportButton
            filename="certifications.csv"
            header={['Workspace', 'Sensitivity', 'Primary owner', 'Secondary owner', 'State', 'Due', 'Last certified', 'Certified by', 'Last outcome']}
            rows={items.map((i) => [
              i.workspaceName,
              i.sensitivity,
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
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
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
          tip="The last review asked for changes or was escalated. It isn’t certified until a clean review."
        />
        <Figure label="Certified" value={data ? data.summary.Certified : null} />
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
            { id: 'attention', label: 'Needs attention', count: attention.length, tone: 'warning' },
            { id: 'Certified', label: 'Certified', count: items.filter((i) => i.state === 'Certified').length },
            { id: 'all', label: 'All', count: items.length },
          ]}
        />
        <ListSearch value={query} onChange={setQuery} label="Search certifications" />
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
                <TableHead>State</TableHead>
                <TableHead className="hidden md:table-cell">Due</TableHead>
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
                      <span className="block text-xs text-muted-foreground">
                        {r.sensitivity}
                        {r.intervalMonths ? ` · every ${r.intervalMonths} months` : ''}
                      </span>
                    </TableCell>
                    <TableCell>
                      {r.lastNotes && r.state === 'Remediation outstanding' ? (
                        <WithTip tip={`${r.lastOutcome}: ${r.lastNotes}`}>
                          <StatusIndicator tone={tone[r.state]}>{r.state}</StatusIndicator>
                        </WithTip>
                      ) : (
                        <StatusIndicator tone={tone[r.state]}>{r.state}</StatusIndicator>
                      )}
                    </TableCell>
                    <TableCell className="hidden tabular-nums md:table-cell">{dueText(r)}</TableCell>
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
                              title="Visible for oversight. The Business Owners or reviewers certify it.">
                          Oversight
                        </span>
                      )}
                      {r.canCertify && (
                        <Button size="sm" variant={r.needsCertification ? 'default' : 'outline'}
                                onClick={() => setCertifying(r)} data-testid="certify">
                          <ClipboardCheck className="size-4" /> Review
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                  {open === r.workspaceId && (
                    <TableRow className="hover:bg-transparent">
                      <TableCell colSpan={6} className="whitespace-normal">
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
      <SignOffDialog
        item={
          certifying && {
            workspaceId: certifying.workspaceId,
            workspaceTitle: certifying.workspaceTitle || certifying.workspaceName,
            reasons: scope(certifying),
            signOffBlock: certifying.signOffBlock,
          }
        }
        requireNotes={certifying?.lastOutcome === 'Changes requested'}
        onClose={() => setCertifying(null)}
        onDone={() => {
          setCertifying(null)
          reload()
        }}
      />
    </GovernancePage>
  )
}
