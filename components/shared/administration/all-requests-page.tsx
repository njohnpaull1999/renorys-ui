'use client'

/**
 * Administration → All Requests (both themes): every request in the services the person oversees,
 * read from each request's own record (the same records My Requests reads). Read only: decisions,
 * retries and cancellations stay on each service's own page, under its own approval rules.
 *
 * Service Administrators see every active service; a service's administrator sees that service.
 * The API decides (403 for anyone else). Normal users keep My Tasks.
 */

import { useCallback, useEffect, useState } from 'react'
import { ArrowRight, Download } from 'lucide-react'

import {
  downloadCsv,
  getAdminRequest,
  getAllRequests,
  type AdminRequestDetail,
  type AdminRequestRow,
  type AdminRequestsPage,
} from '@/lib/api/administration'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { CountTabs, ListSearch } from '@/components/shared/list-page'
import { StatusIndicator, type Tone } from '@/components/shared/status'
import type { Navigate } from '@/components/shared/views'
import { Figure, GovernancePage, LoadingRows, RefreshButton, errorText, formatWhen, shortUpn } from '@/components/shared/governance/kit-page'
import { selectClass } from '@/components/shared/lifecycle/common'
import { AUTO_APPROVED } from '@/lib/api/governance'
import { ApprovalProgressPanel, OVERRIDE_LABEL, OutstandingApprovals, OverrideApproval } from '@/components/shared/approvals/approval-rules'
import { overrideRequest } from '@/lib/api/client'
import { overrideGuestRequest, overrideSponsorChange } from '@/lib/api/lifecycle'
import { overrideAccess } from '@/lib/api/access-requests'
import { overrideWorkspaceChange } from '@/lib/api/renspace'

/** Approve by override, for each kind of request that waits for approval. */
const OVERRIDE: Record<string, (id: string, justification: string) => Promise<unknown>> = {
  workspace: overrideRequest,
  'guest-request': overrideGuestRequest,
  change: overrideWorkspaceChange,
  access: overrideAccess,
  'sponsor-change': overrideSponsorChange,
}

type State = 'all' | 'open' | 'closed'

const SERVICE: Record<string, string> = {
  workspace: 'Workspaces',
  environments: 'Environments',
  migration: 'Migration',
  archive: 'Archive & Restore',
}

function toneOf(status: string): Tone {
  if (status === 'Completed') return 'success'
  if (status === 'Failed' || status === 'Rejected' || status === 'Blocked') return 'danger'
  if (status === 'Awaiting Approval' || status === 'More Information Requested' || status.startsWith('Completed with')) return 'warning'
  if (status === 'Approved' || status === 'Provisioning') return 'info'
  return 'neutral'
}

export function AllRequestsPage({ navigate }: { navigate: Navigate }) {
  const [state, setState] = useState<State>('all')
  const [query, setQuery] = useState('')
  const [type, setType] = useState('')
  const [status, setStatus] = useState('')
  const [service, setService] = useState('')
  const [offset, setOffset] = useState(0)
  const [data, setData] = useState<AdminRequestsPage | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [opened, setOpened] = useState<AdminRequestRow | null>(null)
  const [exportError, setExportError] = useState<string | null>(null)

  const filters = { q: query, type, status, service, state: state === 'all' ? undefined : state }

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    const timer = setTimeout(() => {
      getAllRequests({ ...filters, offset, limit: 50 }, controller.signal)
        .then((d) => {
          setData(d)
          setError(null)
        })
        .catch((cause) => !controller.signal.aborted && setError(errorText(cause, "The requests couldn't be read.")))
        .finally(() => !controller.signal.aborted && setLoading(false))
    }, 200)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, query, type, status, service, offset, attempt])

  const reload = useCallback(() => setAttempt((n) => n + 1), [])
  const reset = () => setOffset(0)
  const t = data?.totals

  async function exportCsv() {
    setExportError(null)
    try {
      await downloadCsv('/requests/export', { q: query, type, status, service, state: filters.state })
    } catch (e) {
      setExportError(errorText(e, "Couldn't export the requests."))
    }
  }

  return (
    <GovernancePage
      title="All Requests"
      description="Every request in the services you administer: who asked, for what, where it stands and who it waits on. Read only: decisions are made where each request is approved."
      error={error}
      testId="all-requests-page"
      actions={
        <>
          <Button variant="outline" size="sm" onClick={exportCsv} data-testid="export-requests">
            <Download className="size-4" aria-hidden /> Export
          </Button>
          <RefreshButton onClick={reload} loading={loading} />
        </>
      }
    >
      {exportError && (
        <Alert variant="destructive">
          <AlertDescription>{exportError}</AlertDescription>
        </Alert>
      )}
      {data && data.unread.length > 0 && (
        <Alert data-testid="requests-unread">
          <AlertDescription>Couldn’t be read just now, so not listed: {data.unread.join(', ')}.</AlertDescription>
        </Alert>
      )}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="requests-figures">
        <Figure label="All requests" value={t?.all ?? null} />
        <Figure label="Open" value={t?.open ?? null} />
        <Figure label="Awaiting approval" value={t?.awaiting ?? null} tone={t?.awaiting ? 'warning' : undefined} />
        <Figure label="Failed or not completed" value={t?.failed ?? null} tone={t?.failed ? 'danger' : undefined} />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <CountTabs
          label="Requests"
          value={state}
          onChange={(v) => {
            setState(v)
            reset()
          }}
          tabs={[
            { id: 'all', label: 'All', count: t?.all ?? 0 },
            { id: 'open', label: 'Open', count: t?.open ?? 0, tone: 'warning' },
            { id: 'closed', label: 'Closed', count: t ? t.all - t.open : 0 },
          ]}
        />
        <ListSearch
          value={query}
          onChange={(v) => {
            setQuery(v)
            reset()
          }}
          label="Search requests"
          placeholder="Reference, requester, target, approver…"
        />
      </div>
      <div className="flex flex-wrap gap-2" data-testid="requests-filters">
        <select className={selectClass.replace('w-full', 'w-56')} aria-label="Request type" value={type}
                onChange={(e) => { setType(e.target.value); reset() }}>
          <option value="">Every request type</option>
          {(data?.types ?? []).map((x) => <option key={x} value={x}>{x}</option>)}
        </select>
        <select className={selectClass.replace('w-full', 'w-48')} aria-label="Status" value={status}
                onChange={(e) => { setStatus(e.target.value); reset() }}>
          <option value="">Every status</option>
          {(data?.statuses ?? []).map((x) => <option key={x} value={x}>{x}</option>)}
        </select>
        {(data?.services.length ?? 0) > 1 && (
          <select className={selectClass.replace('w-full', 'w-48')} aria-label="Service" value={service}
                  onChange={(e) => { setService(e.target.value); reset() }}>
            <option value="">Every service</option>
            {data!.services.map((x) => <option key={x} value={x}>{SERVICE[x] ?? x}</option>)}
          </select>
        )}
      </div>
      {!data && !error && <LoadingRows rows={6} />}
      {data && (
        <div className="overflow-x-auto rounded-lg border border-border/70 bg-card">
          <Table data-testid="requests-table">
            <TableHeader>
              <TableRow>
                <TableHead>Request</TableHead>
                <TableHead>Requester</TableHead>
                <TableHead className="hidden xl:table-cell">Submitted</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="hidden lg:table-cell">Stage · pending approver</TableHead>
                <TableHead className="hidden md:table-cell">Updated</TableHead>
                <TableHead className="text-right"><span className="sr-only">Open</span></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.items.length === 0 && (
                <TableRow>
                  <TableCell colSpan={7} className="py-6 text-center text-sm text-muted-foreground">
                    No request matches.
                  </TableCell>
                </TableRow>
              )}
              {data.items.map((r) => (
                <TableRow key={`${r.family}:${r.id}`} data-testid="request-row" data-family={r.family}>
                  <TableCell>
                    <div className="w-64 min-w-0 lg:w-80">
                      <span className="block truncate font-medium" title={r.target}>{r.target || '—'}</span>
                      <span className="block truncate text-xs text-muted-foreground" title={`${r.type} · ${r.reference}`}>
                        {r.type} · <span className="font-mono">{r.reference}</span>
                      </span>
                    </div>
                  </TableCell>
                  <TableCell className="max-w-[10rem] truncate" title={r.requester ?? undefined}>
                    {r.requester ? shortUpn(r.requester) : <span className="text-muted-foreground">—</span>}
                  </TableCell>
                  <TableCell className="hidden tabular-nums xl:table-cell">{formatWhen(r.createdAt, false)}</TableCell>
                  <TableCell>
                    <span title={r.moduleStatus !== r.status ? `${SERVICE[r.module] ?? r.module}: ${r.moduleStatus}` : undefined}>
                      <StatusIndicator tone={toneOf(r.status)}>{r.status}</StatusIndicator>
                    </span>
                    {r.reason && <span className="block max-w-[14rem] truncate text-xs text-muted-foreground" title={r.reason}>{r.reason}</span>}
                  </TableCell>
                  <TableCell className="hidden max-w-[16rem] lg:table-cell">
                    <span className="block truncate text-[13px]">{r.stage ?? '—'}</span>
                    {r.pendingApprover && (
                      <span className="block truncate text-xs text-muted-foreground" title={r.pendingApprover}>Waiting on {r.pendingApprover}</span>
                    )}
                  </TableCell>
                  <TableCell className="hidden tabular-nums md:table-cell">{formatWhen(r.updatedAt)}</TableCell>
                  <TableCell className="text-right">
                    <Button size="sm" variant="outline" onClick={() => setOpened(r)} data-testid="request-open">
                      Open <ArrowRight className="size-4" />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      {data && data.total > data.limit && (
        <div className="flex items-center justify-end gap-2 text-xs text-muted-foreground">
          {data.offset + 1}–{Math.min(data.offset + data.limit, data.total)} of {data.total}
          <Button size="sm" variant="outline" disabled={data.offset === 0} onClick={() => setOffset(Math.max(0, data.offset - data.limit))}>
            Previous
          </Button>
          <Button size="sm" variant="outline" disabled={data.offset + data.limit >= data.total} onClick={() => setOffset(data.offset + data.limit)}>
            Next
          </Button>
        </div>
      )}
      <RequestDialog row={opened} onClose={() => setOpened(null)} navigate={navigate} onChanged={reload} />
    </GovernancePage>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-1.5">
      <h3 className="text-sm font-medium text-foreground">{title}</h3>
      {children}
    </section>
  )
}

function RequestDialog({
  row: opened,
  onClose,
  navigate,
  onChanged,
}: {
  row: AdminRequestRow | null
  onClose: () => void
  navigate: Navigate
  onChanged?: () => void
}) {
  const [detail, setDetail] = useState<AdminRequestDetail | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [version, setVersion] = useState(0)
  // The latest read of the request (after an override, say), falling back to the list's row.
  const row = opened && detail?.item.id === opened.id ? detail.item : opened

  useEffect(() => {
    if (!opened) return
    const controller = new AbortController()
    setError(null)
    setDetail((d) => (d && d.item.id === opened.id ? d : null))
    getAdminRequest(opened.family, opened.id, controller.signal)
      .then(setDetail)
      .catch((cause) => !controller.signal.aborted && setError(errorText(cause, "The request couldn't be read.")))
    return () => controller.abort()
  }, [opened, version])

  return (
    <Dialog open={!!row} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl" data-testid="request-detail">
        {row && (
          <>
            <DialogHeader>
              <DialogTitle>{row.type}</DialogTitle>
              <DialogDescription>
                <span className="font-mono">{row.reference}</span> · {row.target}
              </DialogDescription>
            </DialogHeader>
            <dl className="grid grid-cols-1 gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2">
              <div><dt className="text-xs text-muted-foreground">Requester</dt><dd>{row.requester ?? '—'}</dd></div>
              <div><dt className="text-xs text-muted-foreground">Service</dt><dd>{SERVICE[row.module] ?? row.module}</dd></div>
              <div><dt className="text-xs text-muted-foreground">Submitted</dt><dd>{formatWhen(row.createdAt)}</dd></div>
              <div><dt className="text-xs text-muted-foreground">Last updated</dt><dd>{formatWhen(row.updatedAt)}</dd></div>
              <div>
                <dt className="text-xs text-muted-foreground">Status</dt>
                <dd><StatusIndicator tone={toneOf(row.status)}>{row.status}</StatusIndicator>{row.moduleStatus !== row.status && <span className="text-xs text-muted-foreground"> ({row.moduleStatus})</span>}</dd>
              </div>
              <div><dt className="text-xs text-muted-foreground">Current stage · pending approver</dt><dd>{row.stage ?? '—'}{row.pendingApprover ? ` · ${row.pendingApprover}` : ''}</dd></div>
              {row.reason && (
                <div className="sm:col-span-2"><dt className="text-xs text-muted-foreground">Failure or exception</dt><dd className="text-destructive">{row.reason}</dd></div>
              )}
              {detail && Object.entries(detail.facts).map(([k, v]) => (
                <div key={k} className="sm:col-span-2"><dt className="text-xs text-muted-foreground">{k}</dt><dd className="break-words">{String(v)}</dd></div>
              ))}
            </dl>
            {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
            {!detail && !error && <LoadingRows rows={3} />}
            {detail && (
              <div className="flex flex-col gap-4">
                <ApprovalProgressPanel progress={detail.approvalProgress} testId="request-approval-progress" />
                {!detail.approvalProgress && <OutstandingApprovals items={detail.outstanding} testId="request-outstanding" />}
                {detail.override && (
                  <Alert data-testid="request-override">
                    <AlertDescription>
                      {OVERRIDE_LABEL} by {detail.override.by ?? '—'}
                      {detail.override.at ? ` on ${formatWhen(detail.override.at)}` : ''}
                      {detail.override.stages.length ? ` · stages: ${detail.override.stages.join(', ')}` : ''}
                      {detail.override.justification ? ` · justification: “${detail.override.justification}”` : ''}. Shown only to
                      Service Administrators; the people involved see the request approved.
                    </AlertDescription>
                  </Alert>
                )}
                {detail.canOverride && OVERRIDE[row.family] && (
                  <div className="flex justify-end">
                    <OverrideApproval
                      name={row.reference}
                      onOverride={(text) => OVERRIDE[row.family](row.id, text)}
                      onDone={() => {
                        setVersion((v) => v + 1)
                        onChanged?.()
                      }}
                    />
                  </div>
                )}
                {detail.decisions.length > 0 && (
                  <Section title="Approval stages and decisions">
                    <ul className="flex flex-col gap-1 text-sm" data-testid="request-decisions">
                      {detail.decisions.map((d, i) => (
                        <li key={i} className="rounded-md border border-border/70 px-3 py-2">
                          <span className="font-medium">{d.stage}</span>{' '}
                          {d.decision ? (
                            <span>
                              : {d.decidedBy === AUTO_APPROVED ? AUTO_APPROVED : `${d.override ? OVERRIDE_LABEL : d.decision} by ${d.decidedBy ?? '—'}`} {d.decidedAt ? `on ${formatWhen(d.decidedAt)}` : ''}
                              {d.basis && !d.override && d.basis !== AUTO_APPROVED ? ` (${d.basis})` : ''}
                            </span>
                          ) : (
                            <span className="text-muted-foreground">: {d.current ? 'waiting on' : 'not reached'} {d.approver}</span>
                          )}
                          {d.requesterApproval && (
                            <span className="block text-xs text-muted-foreground">
                              The requester ({shortUpn(d.requesterApproval.by)}) recorded their own approval on {formatWhen(d.requesterApproval.at)}; it
                              doesn’t complete the approval on its own.
                            </span>
                          )}
                          {d.comment && <span className="block text-xs text-muted-foreground">“{d.comment}”</span>}
                        </li>
                      ))}
                    </ul>
                  </Section>
                )}
                {detail.execution.length > 0 && (
                  <Section title="Execution">
                    <ul className="flex flex-col gap-1 text-sm" data-testid="request-execution">
                      {detail.execution.map((x, i) => (
                        <li key={i}>
                          <span className="font-medium">{x.step}</span>: {x.status}
                          {x.detail && <span className="block text-xs text-muted-foreground">{x.detail}</span>}
                        </li>
                      ))}
                    </ul>
                  </Section>
                )}
                {detail.history.length > 0 && (
                  <Section title="History">
                    <ul className="flex flex-col gap-1 text-sm">
                      {detail.history.map((h, i) => (
                        <li key={i}>
                          <span className="tabular-nums text-muted-foreground">{formatWhen(h.at)}</span> · {h.actor ? shortUpn(h.actor) : '—'} · {h.action}
                          {h.detail && <span className="text-muted-foreground"> — {h.detail}</span>}
                        </li>
                      ))}
                    </ul>
                  </Section>
                )}
                <Section title="Audit trail">
                  {detail.audit.length === 0 ? (
                    <p className="text-sm text-muted-foreground">No audit entries are linked to this request.</p>
                  ) : (
                    <ul className="flex flex-col gap-1 text-sm" data-testid="request-audit">
                      {detail.audit.map((a, i) => (
                        <li key={i}>
                          <span className="tabular-nums text-muted-foreground">{formatWhen(a.at)}</span> · {shortUpn(a.actor)} {a.action} {a.target}
                          {a.detail && <span className="block text-xs text-muted-foreground">{a.detail}</span>}
                        </li>
                      ))}
                    </ul>
                  )}
                </Section>
                {row.view && (
                  <div className="flex justify-end">
                    <Button variant="outline" size="sm" onClick={() => { onClose(); navigate(row.view as Parameters<Navigate>[0]) }}>
                      Open where it is handled <ArrowRight className="size-4" />
                    </Button>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
