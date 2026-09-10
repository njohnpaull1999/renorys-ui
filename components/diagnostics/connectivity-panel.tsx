'use client'

import { useCallback, useEffect, useState } from 'react'
import {
  Check,
  Circle,
  ClipboardCopy,
  Loader2,
  RefreshCw,
  TriangleAlert,
  X,
} from 'lucide-react'

import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import {
  formatReport,
  runDiagnostics,
  type CheckResult,
  type DiagnosticsReport,
} from '@/lib/api/diagnostics'

/**
 * Runs the connectivity checks and shows what each one proves.
 *
 * Each row states its purpose rather than only its outcome, because the useful
 * question when something is broken is not "did it fail" but "what does that
 * tell me" — and a failing check's hint is the only place the CORS-versus-
 * unreachable ambiguity gets explained.
 */
export function ConnectivityPanel() {
  const [report, setReport] = useState<DiagnosticsReport | null>(null)
  const [running, setRunning] = useState(false)
  const [copied, setCopied] = useState(false)

  const run = useCallback(() => {
    setRunning(true)
    const controller = new AbortController()
    runDiagnostics(setReport, controller.signal).finally(() => setRunning(false))
    return () => controller.abort()
  }, [])

  useEffect(() => run(), [run])

  const checks = report?.checks ?? []
  const failed = checks.filter((c) => c.status === 'fail')
  const passed = checks.filter((c) => c.status === 'pass')
  const settled = failed.length + passed.length === checks.length && checks.length > 0

  async function copy() {
    if (!report) return
    try {
      await navigator.clipboard.writeText(formatReport(report))
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // Clipboard access can be refused; the report is on screen regardless.
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <Summary
        settled={settled}
        running={running}
        failedCount={failed.length}
        passedCount={passed.length}
        total={checks.length}
        report={report}
      />

      <div className="flex items-center gap-2">
        <Button onClick={run} disabled={running}>
          <RefreshCw className={cn('size-3.5', running && 'animate-spin')} />
          {running ? 'Running checks…' : 'Run checks again'}
        </Button>
        <Button variant="outline" onClick={copy} disabled={!report}>
          <ClipboardCopy className="size-3.5" />
          {copied ? 'Copied' : 'Copy report'}
        </Button>
      </div>

      <div className="overflow-hidden rounded-xl border border-border bg-card">
        {checks.map((check, i) => (
          <CheckRow key={check.id} check={check} first={i === 0} />
        ))}
      </div>

      <p className="text-xs text-muted-foreground">
        Every check here is read-only. Provisioning is deliberately not exercised —
        opening a diagnostics page should not create a workspace.
      </p>
    </div>
  )
}

function Summary({
  settled,
  running,
  failedCount,
  passedCount,
  total,
  report,
}: {
  settled: boolean
  running: boolean
  failedCount: number
  passedCount: number
  total: number
  report: DiagnosticsReport | null
}) {
  const healthy = settled && failedCount === 0
  return (
    <div
      className={cn(
        'flex flex-col gap-3 rounded-xl border p-5',
        healthy
          ? 'border-success-muted bg-success-muted/30'
          : failedCount > 0
            ? 'border-destructive/20 bg-destructive/5'
            : 'border-border bg-muted/40',
      )}
    >
      <div className="flex items-center gap-2.5">
        <span
          className={cn(
            'flex size-8 items-center justify-center rounded-lg',
            healthy
              ? 'bg-success text-success-foreground'
              : failedCount > 0
                ? 'bg-destructive text-white'
                : 'bg-muted text-muted-foreground',
          )}
        >
          {running ? (
            <Loader2 className="size-4 animate-spin" />
          ) : healthy ? (
            <Check className="size-4" />
          ) : failedCount > 0 ? (
            <X className="size-4" />
          ) : (
            <Circle className="size-4" />
          )}
        </span>
        <div className="flex flex-col">
          <span data-summary className="text-sm font-semibold text-foreground">
            {running
              ? 'Checking connectivity…'
              : healthy
                ? 'Connected to the governance service'
                : failedCount > 0
                  ? `${failedCount} of ${total} checks failed`
                  : 'Not yet run'}
          </span>
          <span className="text-xs text-muted-foreground">
            {passedCount} passed
            {report?.apiBaseUrl ? ` · ${report.apiBaseUrl}` : ' · no API configured'}
          </span>
        </div>
      </div>

      {report?.health && (
        <dl className="grid grid-cols-2 gap-x-6 gap-y-1.5 border-t border-border/60 pt-3 text-xs sm:grid-cols-4">
          <Fact label="Environment" value={report.health.environment} />
          <Fact label="Provisioner" value={report.health.provisioner} />
          <Fact
            label="Storage"
            value={
              report.health.storage === 'postgres'
                ? report.health.databaseReady
                  ? 'Postgres · durable'
                  : 'Postgres configured but UNAVAILABLE'
                : 'In memory · lost on restart'
            }
            // A database that was configured and then failed is the worst case:
            // the service looks healthy while keeping nothing.
            tone={
              report.health.storage === 'postgres' && report.health.databaseReady
                ? 'muted'
                : 'risk'
            }
          />
          <Fact
            label="Microsoft Graph"
            // Three states, not two. 'risk' is reserved for the one that can
            // change a real tenant — holding credentials with writes disabled
            // is the intended resting state, not a warning.
            value={
              report.health.graphConfigured
                ? 'Live — provisioning writes to the tenant'
                : report.health.graphCredentialsPresent
                  ? 'Credentials held, provisioning off'
                  : 'Not configured'
            }
            tone={report.health.graphConfigured ? 'risk' : 'muted'}
          />
          <Fact label="Version" value={report.health.version} />
        </dl>
      )}
    </div>
  )
}

function Fact({
  label,
  value,
  tone = 'muted',
}: {
  label: string
  value: string
  tone?: 'muted' | 'risk'
}) {
  return (
    <div className="flex flex-col" data-fact={label.toLowerCase().replace(/\s+/g, '-')}>
      <dt className="text-muted-foreground">{label}</dt>
      <dd
        className={cn(
          'font-medium',
          tone === 'risk' ? 'text-destructive' : 'text-foreground',
        )}
      >
        {value}
      </dd>
    </div>
  )
}

function CheckRow({ check, first }: { check: CheckResult; first: boolean }) {
  return (
    <div
      data-check={check.id}
      data-status={check.status}
      className={cn(
        'flex items-start gap-3 px-4 py-3.5',
        !first && 'border-t border-border',
        check.status === 'fail' && 'bg-destructive/5',
      )}
    >
      <StatusIcon status={check.status} />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <div className="flex items-baseline gap-2">
          <span className="text-sm font-medium text-foreground">{check.label}</span>
          {check.durationMs !== null && check.status !== 'pending' && (
            <span className="text-xs tabular-nums text-muted-foreground">
              {check.durationMs}ms
            </span>
          )}
        </div>
        <span className="text-xs text-muted-foreground">{check.proves}</span>
        {check.detail && (
          <span
            className={cn(
              'mt-1 font-mono text-xs break-words',
              check.status === 'fail' ? 'text-destructive' : 'text-muted-foreground',
            )}
          >
            {check.detail}
          </span>
        )}
        {check.hint && (
          <span className="mt-1 flex items-start gap-1.5 rounded-md bg-warning-muted/40 px-2 py-1.5 text-xs text-warning-foreground">
            <TriangleAlert className="mt-0.5 size-3 shrink-0" />
            {check.hint}
          </span>
        )}
      </div>
    </div>
  )
}

function StatusIcon({ status }: { status: CheckResult['status'] }) {
  if (status === 'pass') {
    return (
      <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-success text-success-foreground">
        <Check className="size-3" />
      </span>
    )
  }
  if (status === 'fail') {
    return (
      <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-destructive text-white">
        <X className="size-3" />
      </span>
    )
  }
  if (status === 'running') {
    return <Loader2 className="mt-0.5 size-5 shrink-0 animate-spin text-primary" />
  }
  return (
    <span className="mt-0.5 size-5 shrink-0 rounded-full border border-border" />
  )
}
