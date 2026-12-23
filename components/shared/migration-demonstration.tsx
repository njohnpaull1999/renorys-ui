'use client'

import { FlaskConical } from 'lucide-react'

import { useApi } from '@/hooks/use-api'
import { getHealth } from '@/lib/api/client'
import type { MigrationDemoOutcome } from '@/lib/api/types'
import { Alert, AlertDescription } from '@/components/ui/alert'

/**
 * Migration Demonstration Mode, shared by both themes: Azure File Share and SharePoint migrations (and
 * Archive & Restore's file-share restores) run on a simulated engine. The migration pages say so, every
 * simulated job is labelled "Simulated", and the presenter picks how each one ends.
 */

/** The Migration mode in effect, from the service's health (null while it loads). */
export function useMigrationMode(): 'disabled' | 'demo' | 'live' | null {
  const { data } = useApi(getHealth)
  return data ? (data.migrationMode ?? 'disabled') : null
}

export function MigrationDemonstrationBanner() {
  return (
    <Alert data-testid="migration-demonstration-banner">
      <FlaskConical aria-hidden />
      <AlertDescription>
        <span>
          <strong>Demonstration Mode.</strong> Migrations are simulated: the real workflow, stages, approvals and
          history, with nothing read from or written to a file share or SharePoint and no Azure processing. Stages run
          in accelerated time (about a minute from start to finish). Simulated migrations are kept apart from real
          migration history.
        </span>
      </AlertDescription>
    </Alert>
  )
}

const OUTCOMES: { id: MigrationDemoOutcome; label: string; fileShareOnly?: boolean }[] = [
  { id: 'success', label: 'Completes successfully' },
  { id: 'approval', label: 'Plan needs approval by a second person', fileShareOnly: true },
  { id: 'partial', label: 'Partly succeeds (two files fail)' },
  { id: 'failed', label: 'Fails part-way' },
  { id: 'blocked', label: 'Blocked by policy before anything moves', fileShareOnly: true },
]

/** Demonstration Mode only: how the simulated migration should end. */
export function DemoOutcomeField({
  value,
  onChange,
  fileShare,
}: {
  value: MigrationDemoOutcome
  onChange: (outcome: MigrationDemoOutcome) => void
  fileShare: boolean
}) {
  const options = OUTCOMES.filter((o) => fileShare || !o.fileShareOnly)
  const current = options.some((o) => o.id === value) ? value : 'success'
  return (
    <div className="flex flex-col gap-1.5 rounded-lg border border-warning/40 bg-warning-muted/40 px-3 py-2.5">
      <label htmlFor="migration-demo-outcome" className="text-sm font-medium text-foreground">
        Simulated outcome <span className="ml-1 text-xs font-normal text-warning-foreground">Demonstration Mode</span>
      </label>
      <select
        id="migration-demo-outcome"
        data-testid="migration-demo-outcome"
        value={current}
        onChange={(e) => onChange(e.target.value as MigrationDemoOutcome)}
        className="h-9 rounded-md border border-input bg-background px-2 text-sm text-foreground"
      >
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.label}
          </option>
        ))}
      </select>
      <span className="text-xs text-muted-foreground">
        Shows the stages and history for that ending. Nothing is copied.
      </span>
    </div>
  )
}

/** The banner, only while Demonstration Mode is on (for the migration pages). */
export function MigrationDemonstrationNotice() {
  return useMigrationMode() === 'demo' ? <MigrationDemonstrationBanner /> : null
}

/** Marks a migration that ran on the simulated engine. */
export function SimulatedBadge() {
  return (
    <span
      data-testid="migration-simulated-badge"
      className="ml-1.5 rounded border border-warning/50 bg-warning-muted px-1 text-xs font-normal whitespace-nowrap text-warning-foreground"
    >
      Simulated
    </span>
  )
}
