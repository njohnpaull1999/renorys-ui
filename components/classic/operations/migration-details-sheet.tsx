'use client'
// Polaris Classic: the origin/master version of components/operations/migration-details-sheet.tsx, kept for the Classic theme.

import { Check, Circle, CircleDot, Info, ShieldAlert } from 'lucide-react'

import { cn } from '@/lib/utils'
import { ConceptIcon as I } from '@/lib/icons'
import { SharePointLogo } from '@/components/classic/shared/sharepoint-logo'
import type { MigrationJob, MigrationStatus } from '@/lib/api/types'
import { Alert, AlertDescription } from '@/components/ui/alert'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import {
  DirectionLayout,
  DirectionSection,
  MigrationStatusBadge,
  Progress,
  describeDestination,
  describeSource,
  formatBytes,
  formatDateTime,
  formatDuration,
  migrationTypeLabel,
  statusView,
} from '@/components/classic/operations/migration-shared'
import { displayText } from '@/lib/branding'

/**
 * Everything the service reports about one migration, in one place.
 *
 * Only what `GET /migrations` already returns: there is no retry endpoint and
 * no store of engine logs, so neither is offered here. The stages are derived
 * from the current status, not reported step by step by the engine.
 */

const STOPPED: MigrationStatus[] = ['Failed', 'Cancelled', 'PolicyBlocked']

/** The stages a job of this kind passes through, in order. */
function stagesFor(job: MigrationJob): MigrationStatus[] {
  const stages: MigrationStatus[] =
    job.sourceKind === 'azureFiles'
      ? ['Queued', 'Enumerating', 'Compiling', 'AwaitingApproval', 'Copying', 'Verifying']
      : ['Queued', 'Enumerating', 'Copying', 'Verifying']
  // A file-share plan only waits for approval when it was asked to and has
  // degraded losses; leave the step out unless this job is there or was decided.
  return stages.filter(
    (s) => s !== 'AwaitingApproval' || job.status === 'AwaitingApproval' || job.decision !== null,
  )
}

function Stages({ job }: { job: MigrationJob }) {
  if (STOPPED.includes(job.status)) {
    return (
      <p className="text-sm text-muted-foreground">
        Stopped: {statusView[job.status].label.toLowerCase()}. The service doesn&apos;t record which
        stage it reached.
      </p>
    )
  }
  const stages = stagesFor(job)
  const done = job.isTerminal
  const current = stages.indexOf(job.status)
  return (
    <ol className="flex flex-col gap-2">
      {stages.map((s, i) => {
        const state = done || i < current ? 'done' : i === current ? 'current' : 'pending'
        const Icon = state === 'done' ? Check : state === 'current' ? CircleDot : Circle
        return (
          <li
            key={s}
            data-state={state}
            className={cn(
              'flex items-center gap-2 text-sm',
              state === 'pending' ? 'text-muted-foreground' : 'text-foreground',
            )}
          >
            <Icon aria-hidden className={cn('size-4', state === 'current' && 'text-primary')} />
            {statusView[s].label}
            {state === 'current' && <span className="text-xs text-muted-foreground">· now</span>}
          </li>
        )
      })}
      {done && (
        <li className="flex items-center gap-2 text-sm text-foreground">
          <Check aria-hidden className="size-4" />
          {statusView[job.status].label}
        </li>
      )}
    </ol>
  )
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-sm break-words text-foreground">{children}</dd>
    </div>
  )
}

export function MigrationDetailsSheet({
  job,
  workspaceNames,
  open,
  onOpenChange,
}: {
  job: MigrationJob
  workspaceNames: Map<string, string>
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const fromFileShare = job.sourceKind === 'azureFiles'
  const toFileShare = job.destinationKind === 'azureFiles'

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full gap-0 sm:max-w-xl" aria-label="Migration details">
        <SheetHeader className="border-b border-border">
          <SheetTitle>{job.displayName}</SheetTitle>
          <SheetDescription>{migrationTypeLabel(job)}</SheetDescription>
        </SheetHeader>

        <div className="flex flex-1 flex-col gap-6 overflow-y-auto px-4 py-4">
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <MigrationStatusBadge status={job.status} />
              {job.dryRun && (
                <span className="rounded border border-border px-1 text-xs text-muted-foreground">dry run</span>
              )}
            </div>
            <Progress job={job} />
          </div>

          {job.error && (
            <Alert variant="destructive">
              <ShieldAlert aria-hidden />
              <AlertDescription className="break-words">{displayText(job.error)}</AlertDescription>
            </Alert>
          )}
          {job.message && !job.error && <p className="text-sm text-muted-foreground">{displayText(job.message)}</p>}

          <DirectionLayout
            stacked
            source={
              <DirectionSection
                side="source"
                icon={fromFileShare ? I.fileShare : SharePointLogo}
                kind={fromFileShare ? 'Azure file share' : 'SharePoint Online'}
              >
                <p className="text-sm break-words text-foreground">{describeSource(job)}</p>
                {(job.sourceItems?.length ?? 0) > 0 && (
                  <ul className="flex flex-col gap-0.5 text-xs text-muted-foreground" data-testid="migration-picked-items">
                    {job.sourceItems!.map((p) => (
                      <li key={p} className="break-words">
                        {p}
                      </li>
                    ))}
                  </ul>
                )}
              </DirectionSection>
            }
            destination={
              <DirectionSection
                side="destination"
                icon={toFileShare ? I.fileShare : I.workspaces}
                kind={toFileShare ? 'Azure file share' : 'Governed workspace'}
              >
                <p className="text-sm break-words text-foreground">{describeDestination(job, workspaceNames)}</p>
              </DirectionSection>
            }
          />

          <section className="flex flex-col gap-3">
            <h4 className="text-sm font-medium text-foreground">Stages</h4>
            <Stages job={job} />
          </section>

          <section className="flex flex-col gap-3">
            <h4 className="text-sm font-medium text-foreground">Details</h4>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
              <Fact label="Requested by">{job.requestedBy || '—'}</Fact>
              <Fact label="Created">{formatDateTime(job.createdAt)}</Fact>
              {job.scheduledAt && <Fact label="Scheduled for">{formatDateTime(job.scheduledAt)}</Fact>}
              <Fact label="Started">{formatDateTime(job.startedAt)}</Fact>
              <Fact label="Finished">{formatDateTime(job.finishedAt)}</Fact>
              <Fact label="Duration">{formatDuration(job)}</Fact>
              <Fact label="Last update">{formatDateTime(job.updatedAt)}</Fact>
              <Fact label="If a file already exists">
                {job.conflictBehavior === 'rename'
                  ? 'Keep both (rename)'
                  : job.conflictBehavior === 'overwrite'
                  ? 'Overwrite it'
                  : 'Skip it'}
              </Fact>
              <Fact label="Files">
                {job.filesTotal > 0
                  ? `${job.filesCopied} copied · ${job.filesSkipped} skipped · ${job.filesFailed} failed of ${job.filesTotal}`
                  : '—'}
              </Fact>
              <Fact label="Data copied">{formatBytes(job.bytesCopied)}</Fact>
            </dl>
            <Fact label="Migration ID">
              <span className="font-mono text-xs break-all">{job.id}</span>
              <span className="block text-xs text-muted-foreground">
                Quote this reference when reporting a problem.
              </span>
            </Fact>
          </section>

          {job.failures.length > 0 && (
            <section className="flex flex-col gap-2">
              <h4 className="text-sm font-medium text-foreground">Failed files ({job.failures.length})</h4>
              <ul className="divide-y divide-border rounded-lg border border-border">
                {job.failures.map((f) => (
                  <li key={f.path} className="flex flex-col gap-0.5 px-3 py-2">
                    <span className="text-sm break-all text-foreground">{f.path}</span>
                    {f.detail && <span className="text-xs text-muted-foreground">{displayText(f.detail)}</span>}
                  </li>
                ))}
              </ul>
            </section>
          )}

          <Alert>
            <Info aria-hidden />
            <AlertDescription>
              Retrying a migration and viewing engine logs aren&apos;t available yet. To try again,
              start a new migration with the same source and destination.
            </AlertDescription>
          </Alert>
        </div>
      </SheetContent>
    </Sheet>
  )
}
