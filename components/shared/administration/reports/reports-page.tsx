'use client'

/**
 * Administration › Reports (both themes; Service Administrators only, enforced by the API).
 *
 * Read-only governance reporting from RENORYS's report database: no live Microsoft 365 queries when
 * the page opens. The overnight refresh is off until a Service Administrator turns it on; a manual
 * refresh is limited per organisation and runs in the background. Actions stay on the existing pages.
 */

import { useCallback, useEffect, useState } from 'react'
import { CalendarClock, RefreshCw } from 'lucide-react'

import {
  getReportStatus,
  refreshRefusal,
  saveReportSettings,
  startReportRefresh,
  type ReportSettings,
  type ReportStatus,
} from '@/lib/api/reports'
import { cn } from '@/lib/utils'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Switch } from '@/components/ui/switch'
import { ActionError, GovernancePage, LoadingRows, errorText, formatWhen } from '@/components/shared/governance/kit-page'
import { GuestReport } from '@/components/shared/administration/reports/guest-report'
import { WorkspaceReport } from '@/components/shared/administration/reports/workspace-report'

/** Guest User Governance is switched on here once its dashboard is complete and tested (Phase 4). */
const GUEST_REPORT_READY = true

type Tab = 'workspaces' | 'guests'

const STAGE: Record<string, string> = {
  starting: 'starting',
  workspaces: 'reading workspaces',
  guests: 'reading guests',
  'sign-ins': 'reading sign-ins',
  counts: 'recording daily counts',
}

/** The later of two times (ISO strings), either possibly missing. */
function latest(a: string | null, b: string | null): string | null {
  if (!a || !b) return a ?? b
  return new Date(b).getTime() > new Date(a).getTime() ? b : a
}

export function GovernanceReportsPage() {
  const [tab, setTab] = useState<Tab>('workspaces')
  const [status, setStatus] = useState<ReportStatus | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  // The refresh started here, followed to its end; then what happened to it, in place of "started".
  const [following, setFollowing] = useState<string | null>(null)
  const [outcome, setOutcome] = useState<{ tone: 'ok' | 'warn' | 'bad'; text: string } | null>(null)
  const [schedule, setSchedule] = useState(false)

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      setStatus(await getReportStatus(signal))
      setError(null)
    } catch (e) {
      if (!signal?.aborted) setError(errorText(e, "Couldn't load the reports."))
    }
  }, [])

  useEffect(() => {
    const c = new AbortController()
    load(c.signal)
    return () => c.abort()
  }, [load])

  // While a refresh runs, check its progress: every 3 seconds for the one started here, every 10 for one
  // started elsewhere (the schedule, another administrator). The report reloads when any run finishes.
  const running = !!status?.running || following !== null
  useEffect(() => {
    if (!running) return
    const t = setInterval(() => load(), following ? 3_000 : 10_000)
    return () => clearInterval(t)
  }, [running, following, load])

  // Otherwise a light check every 30 seconds (one small status read): rows rewritten from RENORYS after a
  // change elsewhere (instant updates) reload the report too. Skipped while the tab is hidden.
  useEffect(() => {
    if (running) return
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') load()
    }, 30_000)
    return () => clearInterval(t)
  }, [running, load])

  useEffect(() => {
    if (!following || !status || status.running?.id === following) return
    const run = status.lastRun
    if (!run || run.id !== following || run.status === 'running') return
    setFollowing(null)
    setMessage(null)
    const at = formatWhen(run.finishedAt)
    const changed = run.rowsChanged ?? 0
    setOutcome(
      run.status === 'succeeded'
        ? { tone: 'ok', text: `Refresh finished at ${at}: ${changed.toLocaleString('en-GB')} row${changed === 1 ? '' : 's'} updated. The report shows the new data.` }
        : run.status === 'partial'
          ? { tone: 'warn', text: `Refresh finished at ${at} with gaps: ${run.note ?? 'some data could not be read'}` }
          : { tone: 'bad', text: `Refresh failed at ${at}: ${run.note ?? 'no reason recorded'}. The report keeps the data from the last refresh.` },
    )
  }, [following, status])

  async function refresh() {
    setMessage(null)
    setOutcome(null)
    try {
      const started = await startReportRefresh()
      setFollowing(started.runId ?? null)
      setMessage('Refreshing. This page updates when the refresh finishes.')
      await load()
    } catch (e) {
      setMessage(refreshRefusal(e) ?? errorText(e, "The refresh couldn't start."))
    }
  }

  const last = status?.lastSuccess ?? status?.lastRun
  // Any finished run (this page's, the schedule's, another administrator's) or instant row update reloads the report.
  const rowsAt = status?.rowsUpdatedAt?.any ?? null
  const runAt = status?.lastRun?.finishedAt ?? last?.finishedAt ?? null
  const reloadAt = latest(runAt, rowsAt)
  const reportAt = latest(last?.finishedAt ?? null, rowsAt)
  const nextManual = status?.nextManualAt ? new Date(status.nextManualAt) : null
  return (
    <GovernancePage
      title="Reports"
      description="Read-only governance reporting for Service Administrators. Actions stay on the existing pages."
      testId="governance-reports-page"
      error={error}
      actions={
        status?.ready ? (
          <>
            <Button variant="outline" size="sm" onClick={() => setSchedule(true)} data-testid="report-schedule">
              <CalendarClock className="size-3.5" aria-hidden /> Schedule
            </Button>
            <Button
              size="sm"
              onClick={refresh}
              disabled={running || (!!nextManual && nextManual > new Date())}
              title={nextManual ? `The next manual refresh is allowed at ${formatWhen(status?.nextManualAt)}.` : undefined}
              data-testid="report-refresh"
            >
              <RefreshCw className={cn('size-3.5', running && 'animate-spin')} aria-hidden /> {running ? 'Refreshing…' : 'Refresh now'}
            </Button>
          </>
        ) : undefined
      }
    >
      {!status && !error && <LoadingRows rows={4} />}
      {status && !status.ready && (
        <Alert data-testid="reports-not-ready">
          <AlertTitle>Reports aren't available here yet</AlertTitle>
          <AlertDescription>{status.message}</AlertDescription>
        </Alert>
      )}
      {status?.ready && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div role="tablist" aria-label="Report" className="inline-flex rounded-lg border border-border bg-card p-0.5">
              {(
                [
                  ['workspaces', 'Workspace Governance'],
                  ['guests', 'Guest User Governance'],
                ] as [Tab, string][]
              ).map(([id, label]) => {
                const off = id === 'guests' && !GUEST_REPORT_READY
                return (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={tab === id}
                    disabled={off}
                    title={off ? 'In preparation' : undefined}
                    onClick={() => setTab(id)}
                    className={cn(
                      'rounded-md px-3 py-1.5 text-sm font-medium',
                      tab === id ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground',
                      off && 'cursor-not-allowed opacity-60 hover:text-muted-foreground',
                    )}
                    data-testid={`report-tab-${id}`}
                  >
                    {label}
                    {off && <span className="ml-1.5 text-xs font-normal">(in preparation)</span>}
                  </button>
                )
              })}
            </div>
            <div className="flex flex-col items-end text-xs text-muted-foreground" aria-label="Refresh status" data-testid="report-freshness">
              <span className="text-sm text-foreground" data-testid="report-updated-at">
                {reportAt ? `Report updated ${formatWhen(reportAt)}` : 'Not refreshed yet: select Refresh now'}
              </span>
              {last?.finishedAt && (
                <span data-testid="report-data-at">Microsoft 365 and Entra data as at {formatWhen(last.finishedAt)}</span>
              )}
              <span>
                {status.settings.enabled
                  ? `Overnight refresh daily at ${status.settings.time} (${status.settings.timezone === 'UTC' ? 'UTC' : 'UK time'})`
                  : 'Overnight refresh off'}
                {status.lastRun?.status === 'partial' ? ' · last refresh partial' : ''}
                {status.lastRun?.status === 'failed' ? ' · last refresh failed' : ''}
              </span>
              <span>From the RENORYS report database: no live Microsoft 365 queries.</span>
            </div>
          </div>
          {status.lastRun?.status === 'partial' && status.lastRun.note && (
            <Alert>
              <AlertTitle>The last refresh was partial</AlertTitle>
              <AlertDescription>{status.lastRun.note} It resumes at the next refresh.</AlertDescription>
            </Alert>
          )}
          {message && (
            <p role="status" className="text-sm text-muted-foreground" data-testid="report-refresh-message">
              {message}
              {status.running?.stage ? ` Now: ${STAGE[status.running.stage] ?? status.running.stage}.` : ''}
            </p>
          )}
          {outcome && (
            <p
              role="status"
              data-testid="report-refresh-outcome"
              data-tone={outcome.tone}
              className={cn('flex items-center justify-between gap-3 text-sm', outcome.tone === 'bad' ? 'text-destructive' : 'text-foreground')}
            >
              <span>{outcome.text}</span>
              <Button variant="ghost" size="sm" onClick={() => setOutcome(null)}>
                Dismiss
              </Button>
            </p>
          )}
          {tab === 'workspaces' && <WorkspaceReport columns={status.workspaceColumns} refreshedAt={reloadAt} />}
          {tab === 'guests' && (
            <GuestReport
              columns={status.guestColumns}
              refreshedAt={reloadAt}
              defaultThreshold={status.settings.threshold}
              thresholds={status.settings.thresholds}
            />
          )}
          <ScheduleDialog
            open={schedule}
            settings={status.settings}
            onClose={() => setSchedule(false)}
            onSaved={() => {
              setSchedule(false)
              load()
            }}
          />
        </>
      )}
    </GovernancePage>
  )
}

function ScheduleDialog({
  open,
  settings,
  onClose,
  onSaved,
}: {
  open: boolean
  settings: ReportSettings
  onClose: () => void
  onSaved: () => void
}) {
  const [draft, setDraft] = useState(settings)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    if (open) {
      setDraft(settings)
      setError(null)
    }
  }, [open, settings])

  async function save() {
    setBusy(true)
    setError(null)
    try {
      await saveReportSettings({ enabled: draft.enabled, time: draft.time, manualEveryMinutes: draft.manualEveryMinutes })
      onSaved()
    } catch (e) {
      setError(errorText(e, "The schedule couldn't be saved."))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md" data-testid="report-schedule-dialog">
        <DialogHeader>
          <DialogTitle>Overnight refresh schedule</DialogTitle>
          <DialogDescription>
            Applies to this organisation. Only one refresh runs at a time: a scheduled or manual refresh never starts while another is running. Every refresh is
            incremental and audited.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4 text-sm">
          <label className="flex items-center justify-between gap-3">
            <span>Refresh every night</span>
            <Switch checked={draft.enabled} onCheckedChange={(on) => setDraft((d) => ({ ...d, enabled: on }))} aria-label="Refresh every night" />
          </label>
          <label className="flex items-center justify-between gap-3">
            <span>Daily at (UK time)</span>
            <select
              className="h-8 rounded-md border border-input bg-background px-2"
              value={draft.time}
              onChange={(e) => setDraft((d) => ({ ...d, time: e.target.value }))}
              disabled={!draft.enabled}
            >
              {['00:00', '01:00', '02:00', '03:00', '04:00', '05:00'].map((t) => (
                <option key={t} value={t}>
                  {t === '02:00' ? '02:00 (default)' : t}
                </option>
              ))}
              {!['00:00', '01:00', '02:00', '03:00', '04:00', '05:00'].includes(draft.time) && <option value={draft.time}>{draft.time}</option>}
            </select>
          </label>
          <label className="flex items-center justify-between gap-3">
            <span>Manual refresh at most</span>
            <select
              className="h-8 rounded-md border border-input bg-background px-2"
              value={draft.manualEveryMinutes}
              onChange={(e) => setDraft((d) => ({ ...d, manualEveryMinutes: Number(e.target.value) }))}
            >
              {[15, 30, 60, 120, 240].map((m) => (
                <option key={m} value={m}>
                  {m < 60 ? `once every ${m} minutes` : m === 60 ? 'once an hour (default)' : `once every ${m / 60} hours`}
                </option>
              ))}
            </select>
          </label>
          <p className="text-xs text-muted-foreground">The manual limit is shared by all administrators of this organisation.</p>
          <ActionError message={error} />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={save} disabled={busy}>
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
