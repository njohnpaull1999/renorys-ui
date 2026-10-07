'use client'

/**
 * Pre-Migration Assessment (spec 21): inventory a source and report what will
 * and won't migrate cleanly, area by area, with a prioritised remediation plan.
 * The ROT detection page lives in ./rot-detection and is re-exported here.
 */

import { useEffect, useState } from 'react'
import { ChevronDown, ChevronRight, Download, RefreshCw, ScanSearch } from 'lucide-react'

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { Panel } from '@/components/shared/panel'
import { Stat } from '@/components/shared/stat'
import { ToneBadge } from '@/components/shared/status'
import type { Navigate } from '@/components/shared/views'
import {
  AssessmentHistory,
  FindingsTable,
  Hint,
  NoDeletionNote,
  SeverityBadge,
  errorText,
  formatDateTime,
} from '@/components/shared/operations/assessment-parts'
import {
  AssessmentStatusBanner,
  RunAssessmentForm,
  handOffToRot,
  useAssessment,
  useAssessmentHistory,
} from '@/components/shared/operations/assessment-run'
import { isApiConfigured } from '@/lib/api/client'
import { downloadAssessmentCsv, formatBytes, type AssessmentArea } from '@/lib/api/assessment'

export { RotDetectionPage } from '@/components/shared/operations/rot-detection'

function Breakdown({ title, rows }: { title: string; rows: { label: string; count: number; bytes: number }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.bytes))
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <h4 className="text-sm font-medium">{title}</h4>
      <ul className="flex flex-col gap-1.5">
        {rows.map((r) => (
          <li key={r.label} className="flex flex-col gap-0.5 text-xs">
            <div className="flex justify-between gap-2">
              <span className="truncate text-foreground">{r.label}</span>
              <span className="shrink-0 text-muted-foreground tabular-nums">
                {r.count.toLocaleString()} · {formatBytes(r.bytes)}
              </span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
              <div className="h-full rounded-full bg-primary" style={{ width: `${(100 * r.bytes) / max}%` }} />
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}

function PermissionsExtras({ metrics }: { metrics: Record<string, unknown> }) {
  const owners = (metrics.owners as string[] | undefined) ?? []
  const contributors = (metrics.topContributors as { label: string; count: number }[] | undefined) ?? []
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <div className="flex flex-col gap-1 text-sm">
        <h4 className="font-medium">Owners</h4>
        {owners.length ? (
          owners.map((o) => (
            <span key={o} className="text-muted-foreground">
              {o}
            </span>
          ))
        ) : (
          <span className="text-muted-foreground">Not known for this source — name owners before migrating.</span>
        )}
      </div>
      <div className="flex flex-col gap-1 text-sm">
        <h4 className="font-medium">Top contributors</h4>
        {contributors.length ? (
          contributors.map((c) => (
            <span key={c.label} className="text-muted-foreground">
              {c.label} · {c.count.toLocaleString()} files
            </span>
          ))
        ) : (
          <span className="text-muted-foreground">Not available.</span>
        )}
      </div>
    </div>
  )
}

function RemediationTable({ area }: { area: AssessmentArea }) {
  return (
    <div className="overflow-auto rounded-lg border border-border/70">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="w-12">#</TableHead>
            <TableHead>Priority</TableHead>
            <TableHead className="hidden md:table-cell">Area</TableHead>
            <TableHead>Action</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {area.actions.map((a) => (
            <TableRow key={a.priority}>
              <TableCell className="tabular-nums">{a.priority}</TableCell>
              <TableCell>
                <SeverityBadge severity={a.severity} />
              </TableCell>
              <TableCell className="hidden text-muted-foreground md:table-cell">{a.area}</TableCell>
              <TableCell className="min-w-64 whitespace-normal">{a.action}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}

const AREA_HELP: Record<AssessmentArea['key'], string> = {
  source: 'Volume, file types, age and the largest libraries — the basis for sizing the migration.',
  permissions: 'Items that break inheritance or are shared externally need review before they move.',
  rot: 'Redundant, obsolete and trivial content scored by an explainable rules-based model with hooks for AI scoring.',
  duplicates: 'The same file stored more than once, by content hash where available, otherwise by name and size.',
  large: 'Files of 250 MB or more: slow to migrate and to sync.',
  unsupported: 'SharePoint and OneDrive limits: invalid characters, reserved names, 400-character paths and blocked types.',
  remediation: 'Every area’s recommendations, ordered by severity and the number of items affected.',
}

function AreaCard({
  area,
  onOpenRot,
}: {
  area: AssessmentArea
  onOpenRot?: () => void
}) {
  const [open, setOpen] = useState(false)
  return (
    <Card size="sm" data-testid={`area-${area.key}`}>
      <CardContent className="flex flex-col gap-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex min-w-0 flex-col gap-0.5">
            <div className="flex items-center gap-1">
              <h3 className="text-base font-semibold text-foreground">{area.title}</h3>
              <Hint label={`About ${area.title}`}>{AREA_HELP[area.key]}</Hint>
            </div>
            <p className="text-sm text-muted-foreground">{area.summary}</p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <span className="text-2xl leading-none font-semibold tabular-nums" title="Findings">
              {area.findings.toLocaleString()}
            </span>
            <SeverityBadge severity={area.severity} />
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
            {open ? <ChevronDown /> : <ChevronRight />} {open ? 'Hide details' : 'Show details'}
          </Button>
          {area.key === 'rot' && onOpenRot && (
            <Button variant="ghost" size="sm" onClick={onOpenRot}>
              <ScanSearch /> Review in ROT detection
            </Button>
          )}
        </div>
        {open && (
          <div className="flex flex-col gap-4 border-t border-border/70 pt-3">
            {area.breakdowns.length > 0 && (
              <div className="grid gap-6 md:grid-cols-3">
                {area.breakdowns.map((b) => (
                  <Breakdown key={b.title} title={b.title} rows={b.rows} />
                ))}
              </div>
            )}
            {area.key === 'permissions' && <PermissionsExtras metrics={area.metrics} />}
            {area.key === 'remediation' ? (
              <RemediationTable area={area} />
            ) : (
              area.key !== 'source' && <FindingsTable rows={area.details} total={area.detailsTotal} />
            )}
            {area.key !== 'remediation' && area.recommendations.length > 0 && (
              <div className="flex flex-col gap-1.5">
                <h4 className="text-sm font-medium">Recommendations</h4>
                <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
                  {area.recommendations.map((r) => (
                    <li key={r}>{r}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  )
}

export function MigrationAssessmentPage({ navigate }: { navigate: Navigate }) {
  const history = useAssessmentHistory()
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const { assessment, error } = useAssessment(selectedId, history.reload)
  const [exporting, setExporting] = useState(false)
  const [exportError, setExportError] = useState<string | null>(null)

  // Show the most recent assessment on first load.
  useEffect(() => {
    if (selectedId === null && history.items && history.items.length > 0) setSelectedId(history.items[0].id)
  }, [history.items, selectedId])

  const exportCsv = async () => {
    if (!assessment) return
    setExporting(true)
    setExportError(null)
    try {
      await downloadAssessmentCsv(assessment.id)
    } catch (e) {
      setExportError(errorText(e))
    } finally {
      setExporting(false)
    }
  }

  const rot = assessment?.rot?.summary
  const high = assessment?.areas.filter((a) => a.severity === 'High' && a.key !== 'remediation').length ?? 0

  return (
    <div className="flex w-full flex-1 flex-col gap-4 p-4 md:px-6 md:py-5">
      <div className="flex flex-col gap-1">
        <h1 className="text-[26px] leading-8 font-semibold tracking-tight text-foreground">Pre-Migration Assessment</h1>
        <p className="text-sm text-muted-foreground">
          Inventory a workspace, SharePoint site or file share and see what will and won&apos;t migrate cleanly — with a
          prioritised remediation plan.
        </p>
      </div>

      {!isApiConfigured && (
        <Alert>
          <AlertTitle>No API configured</AlertTitle>
          <AlertDescription>Set NEXT_PUBLIC_POLARIS_API_URL to run assessments.</AlertDescription>
        </Alert>
      )}

      <Panel
        title="Source"
        description="What to assess. The inventory is read-only: nothing in the source is changed."
      >
        <RunAssessmentForm
          onStarted={(a) => {
            setSelectedId(a.id)
            history.reload()
          }}
        />
      </Panel>

      {error && (
        <Alert variant="destructive">
          <AlertTitle>The assessment couldn&apos;t be loaded</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {selectedId && !assessment && !error && <Skeleton className="h-40 w-full" />}

      {assessment && (
        <section className="flex flex-col gap-4" aria-label="Assessment results">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 flex-col">
              <h2 className="text-lg font-semibold text-foreground">{assessment.source.label}</h2>
              <p className="text-xs text-muted-foreground">
                {assessment.source.value} · run {formatDateTime(assessment.createdAt)} by {assessment.requestedBy}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <ToneBadge
                tone={assessment.status === 'Completed' ? 'success' : assessment.status === 'Failed' ? 'danger' : 'info'}
              >
                {assessment.status}
              </ToneBadge>
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={exportCsv}
                      disabled={assessment.status !== 'Completed' || exporting}
                    />
                  }
                >
                  <Download /> Export CSV
                </TooltipTrigger>
                <TooltipContent>Every finding, recommendation and ROT decision as a spreadsheet.</TooltipContent>
              </Tooltip>
            </div>
          </div>
          {exportError && <p className="text-sm text-destructive">{exportError}</p>}

          <AssessmentStatusBanner assessment={assessment} />

          {assessment.status === 'Completed' && (
            <>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <Stat label="Files" value={assessment.totals.items.toLocaleString()} hint={formatBytes(assessment.totals.bytes)} />
                <Stat
                  label="High-severity areas"
                  value={high}
                  tone={high ? 'danger' : undefined}
                  hint="Areas to resolve before migrating"
                />
                <Stat
                  label="ROT recommendations"
                  value={(rot?.count ?? 0).toLocaleString()}
                  hint={`${formatBytes(rot?.bytes ?? 0)} · ${rot?.percentOfStorage ?? 0}% of storage`}
                />
                <Stat
                  label="Potential saving (high confidence)"
                  value={formatBytes(rot?.highConfidenceBytes ?? 0)}
                  hint="If reviewed and removed in the source"
                />
              </div>
              <div className="grid gap-3 xl:grid-cols-2">
                {assessment.areas.map((area) => (
                  <AreaCard
                    key={area.key}
                    area={area}
                    onOpenRot={() => {
                      handOffToRot(assessment.id)
                      navigate('rot-detection')
                    }}
                  />
                ))}
              </div>
              <NoDeletionNote />
            </>
          )}
        </section>
      )}

      <Panel
        title="History"
        description="Your assessments, newest first."
        flush
        action={
          <Button variant="ghost" size="sm" onClick={history.reload} aria-label="Refresh history">
            <RefreshCw />
          </Button>
        }
      >
        {history.error ? (
          <p className="px-4 pb-4 text-sm text-destructive">{history.error}</p>
        ) : history.items === null ? (
          <div className="px-4 pb-4">
            <Skeleton className="h-16 w-full" />
          </div>
        ) : (
          <div className="px-2 pb-2">
            <AssessmentHistory items={history.items} selectedId={selectedId} onSelect={setSelectedId} />
          </div>
        )}
      </Panel>
    </div>
  )
}
