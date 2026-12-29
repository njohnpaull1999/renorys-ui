'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { FlaskConical } from 'lucide-react'

import { getArchiveDemonstrationInventory, type ArchiveDemonstrationInventory } from '@/lib/api/client'
import type { ApiWorkspace, ArchiveInfo } from '@/lib/api/types'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { useArchiveConfigured, useArchiveMode } from '@/components/shared/workspace-archive'

/**
 * Microsoft 365 Archive Demonstration Mode on Archive & Restore, shared by both themes
 * (decisions 1A and 2A). Simulated archive state lives apart from the real workspace: only these
 * screens show it, and always labelled "Simulated". Nothing is archived in Microsoft 365.
 */

const ACTIVE: ArchiveInfo = {
  state: 'Active',
  archivedAt: null,
  archivedBy: null,
  reason: null,
  reactivatedAt: null,
  reactivatedBy: null,
  rearchiveAfter: null,
  suggestionSnoozedUntil: null,
}

/** States the simulation is still moving through; the page asks again until they settle. */
const MOVING = new Set<ArchiveInfo['state']>(['Archiving', 'Recently archived', 'Reactivating'])
const POLL_MS = 4000

export function formatBytes(bytes: number | null | undefined): string {
  if (bytes == null) return '—'
  const units = ['bytes', 'KB', 'MB', 'GB', 'TB']
  let value = bytes
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit += 1
  }
  return unit === 0 ? `${value} bytes` : `${value.toFixed(value < 10 ? 1 : 0)} ${units[unit]}`
}

export interface ArchiveDemonstration {
  /** Archive & Restore's Microsoft 365 parts are usable: Live, or Demonstration Mode. */
  archiveOn: boolean
  demo: boolean
  inventory: ArchiveDemonstrationInventory | null
  /** The workspaces with their simulated archive state in Demonstration Mode; unchanged otherwise. */
  workspaces: ApiWorkspace[]
  /** Simulated site sizes by workspace id (Demonstration Mode only). */
  sizes: Record<string, number | null> | undefined
  refresh: () => void
}

export function useArchiveDemonstration(workspaces: ApiWorkspace[]): ArchiveDemonstration {
  const live = useArchiveConfigured()
  const mode = useArchiveMode()
  const demo = mode === 'demo'
  const [inventory, setInventory] = useState<ArchiveDemonstrationInventory | null>(null)
  const [tick, setTick] = useState(0)
  const refresh = useCallback(() => setTick((t) => t + 1), [])

  useEffect(() => {
    if (!demo) return
    const ctrl = new AbortController()
    getArchiveDemonstrationInventory(ctrl.signal)
      .then(setInventory)
      .catch(() => {
        /* a failed read keeps the last inventory; the next refresh tries again */
      })
    return () => ctrl.abort()
  }, [demo, tick])

  const moving = Boolean(inventory?.sites.some((s) => MOVING.has(s.state)))
  useEffect(() => {
    if (!demo || !moving) return
    const id = window.setInterval(refresh, POLL_MS)
    return () => window.clearInterval(id)
  }, [demo, moving, refresh])

  const overlaid = useMemo(() => {
    if (!demo) return workspaces
    const byId = new Map((inventory?.sites ?? []).map((s) => [s.workspaceId, s]))
    return workspaces.map((w) => {
      const s = byId.get(w.id)
      return {
        ...w,
        archive: s
          ? { ...ACTIVE, state: s.state, archivedAt: s.archivedAt, archivedBy: s.archivedBy, reason: s.reason }
          : ACTIVE,
      }
    })
  }, [demo, workspaces, inventory])

  const sizes = useMemo(
    () => (demo ? Object.fromEntries((inventory?.sites ?? []).map((s) => [s.workspaceId, s.sizeBytes])) : undefined),
    [demo, inventory],
  )

  return { archiveOn: live || demo, demo, inventory, workspaces: overlaid, sizes, refresh }
}

/** The Demonstration Mode notice, with the simulated storage totals (decision 2A). */
export function ArchiveDemonstrationBanner({ inventory }: { inventory: ArchiveDemonstrationInventory | null }) {
  const t = inventory?.timings
  return (
    <Alert data-testid="archive-demonstration-banner">
      <FlaskConical aria-hidden />
      <AlertDescription className="flex flex-col gap-1">
        <span>
          <strong>Demonstration Mode.</strong> Microsoft 365 Archive and restore are simulated. Nothing is archived in
          Microsoft 365, no archive charges apply and no one is emailed. Stages run in accelerated time
          {t
            ? ` (archiving about ${t.archivingSeconds} seconds, recently archived ${Math.round(t.recentlyArchivedSeconds / 60)} minutes, reactivating about ${t.reactivatingSeconds} seconds)`
            : ''}
          .
        </span>
        {inventory && (
          <span data-testid="archive-demonstration-totals">
            Simulated archive storage: {inventory.sites.length} {inventory.sites.length === 1 ? 'site' : 'sites'} and{' '}
            {inventory.files.count} {inventory.files.count === 1 ? 'file' : 'files'}, {formatBytes(inventory.totalBytes)} in
            total.
          </span>
        )}
      </AlertDescription>
    </Alert>
  )
}

/** The "Simulated" label beside anything that only exists in the demonstration. */
export function SimulatedBadge() {
  return (
    <span className="ml-2 inline-flex h-5 items-center rounded-full bg-warning-muted px-2 text-[11px] font-medium text-warning">
      Simulated
    </span>
  )
}

/**
 * The short "Simulated" line wherever an archive or reactivation is started or shown in
 * Demonstration Mode (UAT, 24 Dec: simulated archival must be clear throughout). `what` says what
 * is simulated here.
 */
export function SimulatedArchiveNote({ what, testId }: { what: string; testId?: string }) {
  return (
    <p
      data-testid={testId ?? 'archive-simulated-note'}
      className="flex items-start gap-2 rounded-lg border border-warning/30 bg-warning-muted/60 px-3 py-2 text-xs text-foreground"
    >
      <FlaskConical className="mt-0.5 size-3.5 shrink-0 text-warning" aria-hidden />
      <span>
        <span className="font-medium">Simulated: Demonstration Mode.</span> {what} Nothing changes in Microsoft 365, no
        archive charges apply and no one is emailed.
      </span>
    </p>
  )
}
