'use client'

import { useEffect, useState } from 'react'
import { Archive, CircleAlert, Info, Loader2, RotateCcw } from 'lucide-react'

import { cn } from '@/lib/utils'
import { useApi } from '@/hooks/use-api'
import {
  ApiError,
  archiveWorkspace,
  getArchiveEligibility,
  getHealth,
  reactivateWorkspace,
  snoozeArchiveSuggestion,
} from '@/lib/api/client'
import type { ArchiveEligibility, ArchiveInfo } from '@/lib/api/types'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/textarea'

/**
 * Microsoft 365 Archive in the UI (docs/specs/m365-archive), shared by Polaris
 * Modern and Classic: the confirm dialog (archive or reactivate), the banner
 * an archived workspace shows, and the suggestion an inactive one shows.
 *
 * Owners act directly (D1, D3). Before archiving, the dialog says exactly what
 * happens (R1.2) and every reason it can't happen yet (R2).
 */

/** Whether live archiving is switched on for this organisation (`/health`). False in Demonstration Mode:
 *  Manage Workspace and the workspace lists keep the workspace's real state (decision 1A). */
export function useArchiveConfigured(): boolean {
  const { data } = useApi(getHealth)
  return Boolean(data?.m365ArchiveConfigured)
}

/** The Microsoft 365 Archive mode in effect. Archive & Restore works in Live and Demonstration Mode. */
export function useArchiveMode(): 'disabled' | 'demo' | 'live' | null {
  const { data } = useApi(getHealth)
  return data ? (data.m365ArchiveMode ?? (data.m365ArchiveConfigured ? 'live' : 'disabled')) : null
}

export const isArchived = (archive?: ArchiveInfo | null) => Boolean(archive && archive.state !== 'Active')

function formatDate(iso: string | null | undefined) {
  if (!iso) return null
  const d = new Date(iso)
  return Number.isNaN(d.getTime())
    ? null
    : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}

const CONSEQUENCES = [
  'Everyone, owners included, loses access to the site and its files until it is reactivated.',
  'The Microsoft 365 group, its mailbox and any Team stay active; only the site is archived.',
  'Search, retention policies and eDiscovery still cover the content.',
  'Reactivation is immediate for the first 7 days, and can take up to 24 hours after that.',
  "Once reactivated, it can't be archived again for 4 months.",
  "Archived storage is billed by Microsoft only beyond your organisation's storage quota.",
]

/**
 * Archive or reactivate one workspace. Loads its eligibility when opened and
 * offers whichever action its state allows.
 */
export function WorkspaceArchiveDialog({
  workspaceId,
  workspaceName,
  open,
  onOpenChange,
  onChanged,
}: {
  workspaceId: string
  workspaceName: string
  open: boolean
  onOpenChange: (open: boolean) => void
  onChanged?: (eligibility: ArchiveEligibility) => void
}) {
  const [eligibility, setEligibility] = useState<ArchiveEligibility | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!open) return
    const controller = new AbortController()
    setEligibility(null)
    setLoadError(null)
    setActionError(null)
    setReason('')
    getArchiveEligibility(workspaceId, controller.signal)
      .then(setEligibility)
      .catch((cause) => {
        if (!controller.signal.aborted) {
          setLoadError(cause instanceof ApiError ? cause.message : "Couldn't check whether it can be archived.")
        }
      })
    return () => controller.abort()
  }, [open, workspaceId])

  const state = eligibility?.archive.state
  const reactivating = state === 'Recently archived' || state === 'Archived'

  async function act() {
    if (!eligibility) return
    setBusy(true)
    setActionError(null)
    try {
      const updated = reactivating
        ? await reactivateWorkspace(workspaceId)
        : await archiveWorkspace(workspaceId, reason.trim())
      onChanged?.(updated)
      onOpenChange(false)
    } catch (cause) {
      setActionError(cause instanceof ApiError ? cause.message : 'That didn’t work. Try again in a moment.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent data-testid="archive-dialog" className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {reactivating ? `Reactivate ${workspaceName}?` : `Archive ${workspaceName}?`}
          </DialogTitle>
          <DialogDescription>
            {reactivating
              ? 'The site and its files come back exactly as they were, with the same access.'
              : 'The site moves to Microsoft 365 Archive. Nothing is deleted.'}
          </DialogDescription>
        </DialogHeader>

        {eligibility?.simulated && (
          <p
            data-testid="archive-dialog-simulated"
            className="rounded-lg bg-warning-muted px-3 py-2 text-xs font-medium text-warning-foreground"
          >
            Simulated: Demonstration Mode. Nothing changes in Microsoft 365 and no one is emailed.
          </p>
        )}

        {!eligibility && !loadError && (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" aria-hidden /> Checking with Microsoft 365…
          </p>
        )}
        {loadError && <Problem>{loadError}</Problem>}

        {eligibility && !eligibility.configured && (
          <Problem>Archiving isn&apos;t enabled for this organisation yet.</Problem>
        )}

        {eligibility?.configured && !reactivating && state === 'Active' && (
          <>
            <ul className="flex flex-col gap-1.5 rounded-lg border border-border bg-muted/40 p-3 text-xs text-foreground">
              {CONSEQUENCES.map((line) => (
                <li key={line} className="flex gap-2">
                  <Info className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                  <span>{line}</span>
                </li>
              ))}
            </ul>
            {eligibility.blockers.length > 0 && (
              <div className="flex flex-col gap-1.5" data-testid="archive-blockers">
                <p className="text-xs font-medium text-foreground">It can&apos;t be archived yet:</p>
                {eligibility.blockers.map((b) => (
                  <Problem key={b.code}>{b.message}</Problem>
                ))}
              </div>
            )}
            {eligibility.canArchive && (
              <label className="flex flex-col gap-1.5 text-xs font-medium text-foreground">
                Reason (recorded in the audit log)
                <Textarea
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  maxLength={1000}
                  placeholder="Optional, e.g. Project closed in September"
                  disabled={busy}
                />
              </label>
            )}
          </>
        )}

        {eligibility?.configured && reactivating && (
          <p className="rounded-lg border border-border bg-muted/40 p-3 text-xs text-foreground">
            {eligibility.reactivation} Once reactivated, it can&apos;t be archived again for 4 months.
          </p>
        )}

        {eligibility?.configured && (state === 'Archiving' || state === 'Reactivating') && (
          <p className="text-sm text-muted-foreground">
            {state === 'Archiving' ? 'Archiving is under way.' : eligibility.reactivation}
          </p>
        )}

        {actionError && <Problem>{actionError}</Problem>}

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={busy}>
            Cancel
          </Button>
          {reactivating ? (
            <Button onClick={act} disabled={busy || !eligibility?.canReactivate}>
              <RotateCcw className="size-4" />
              {busy ? 'Reactivating…' : 'Reactivate'}
            </Button>
          ) : (
            <Button
              variant="destructive"
              onClick={act}
              disabled={busy || !eligibility?.canArchive}
            >
              <Archive className="size-4" />
              {busy ? 'Archiving…' : 'Archive workspace'}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function Problem({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex gap-2 rounded-md border border-destructive/20 bg-destructive/5 px-3 py-2 text-xs text-destructive">
      <CircleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
      <span>{children}</span>
    </p>
  )
}

/** What an archived workspace's page says about it (R7.2). */
export function ArchiveBanner({
  archive,
  canReactivate,
  onReactivate,
  className,
}: {
  archive: ArchiveInfo
  canReactivate: boolean
  onReactivate: () => void
  className?: string
}) {
  const when = formatDate(archive.archivedAt)
  const by = archive.archivedBy ?? 'an administrator in the SharePoint admin center'
  const timing =
    archive.state === 'Recently archived'
      ? 'Reactivation is immediate.'
      : archive.state === 'Archived'
        ? 'Reactivation can take up to 24 hours.'
        : archive.state === 'Reactivating'
          ? 'Reactivation is under way; it can take up to 24 hours.'
          : 'Archiving is under way.'
  return (
    <div
      data-testid="archive-banner"
      className={cn('flex flex-wrap items-start justify-between gap-3 rounded-lg border border-border bg-muted/50 p-3', className)}
    >
      <div className="flex min-w-0 gap-2.5">
        <Archive className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
        <div className="flex min-w-0 flex-col gap-0.5 text-sm">
          <span className="font-medium text-foreground">{archive.state} in Microsoft 365</span>
          <span className="text-xs text-muted-foreground">
            {when ? `Archived ${when} by ${by}.` : `Archived by ${by}.`} {timing} Members can&apos;t open the site, and
            access can&apos;t change, until it is reactivated.
          </span>
          {archive.reason && <span className="text-xs text-muted-foreground">Reason: {archive.reason}</span>}
        </div>
      </div>
      {canReactivate && (archive.state === 'Recently archived' || archive.state === 'Archived') && (
        <Button size="sm" variant="outline" onClick={onReactivate}>
          <RotateCcw className="size-4" />
          Reactivate
        </Button>
      )}
    </div>
  )
}

/** Shown to owners on an inactive workspace (R5): archive it, or keep it active. */
export function ArchiveSuggestion({
  workspaceId,
  lastActivityAt,
  onArchive,
  onKept,
  className,
}: {
  workspaceId: string
  lastActivityAt: string | null | undefined
  onArchive: () => void
  onKept: (eligibility: ArchiveEligibility) => void
  className?: string
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const since = formatDate(lastActivityAt)

  async function keep() {
    setBusy(true)
    setError(null)
    try {
      onKept(await snoozeArchiveSuggestion(workspaceId))
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : 'That didn’t work. Try again in a moment.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      data-testid="archive-suggestion"
      className={cn('flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-brand-muted/40 p-3', className)}
    >
      <div className="flex min-w-0 flex-col gap-0.5 text-sm">
        <span className="font-medium text-foreground">Suggested for archiving</span>
        <span className="text-xs text-muted-foreground">
          {since ? `No one has changed anything here since ${since}.` : 'No recent activity.'} Archiving frees active
          storage and declutters search; nothing is deleted.
        </span>
        {error && <span className="text-xs text-destructive">{error}</span>}
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <Button size="sm" variant="ghost" onClick={keep} disabled={busy}>
          Keep active
        </Button>
        <Button size="sm" variant="outline" onClick={onArchive} disabled={busy}>
          <Archive className="size-4" />
          Archive…
        </Button>
      </div>
    </div>
  )
}
