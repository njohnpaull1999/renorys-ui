'use client'

/**
 * Renewals waiting on the person (both themes), at the top of My Tasks → Access Reviews: the
 * workspaces they must renew as a Business Owner and the guests they sponsor whose renewal is
 * open. Each row opens its guided renewal. Nothing is shown when nothing is due.
 */

import { RefreshCcw, UserRound } from 'lucide-react'

import { useWorkChanged } from '@/lib/work-changed'

import { getRenewalTasks, type RenewalTask } from '@/lib/api/lifecycle'
import { openWithTarget } from '@/lib/lifecycle-target'
import { Button } from '@/components/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { StatusIndicator } from '@/components/shared/status'
import type { Navigate } from '@/components/shared/views'
import { ActionError, LoadingRows, useLoad } from '@/components/shared/governance/kit-page'
import { day, renewalTone } from '@/components/shared/lifecycle/common'

export function RenewalTasks({ navigate }: { navigate: Navigate }) {
  const { data, error, loading, reload } = useLoad((signal) => getRenewalTasks(signal))
  useWorkChanged(reload)
  if (loading && !data) return <LoadingRows rows={2} />
  if (error) return <ActionError message={error} />
  const items = data?.items ?? []
  if (items.length === 0) return null
  return (
    <section className="flex flex-col gap-2" aria-label="Renewals" data-testid="renewal-tasks">
      <div>
        <h2 className="text-sm font-semibold text-foreground">Renewals ({items.length})</h2>
        <p className="text-xs text-muted-foreground">
          Workspaces you renew as a Business Owner, owners to replace, and guests you sponsor. Renewing a workspace signs off its access
          review.
        </p>
      </div>
      <div className="overflow-x-auto rounded-lg border border-border/70 bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Renewal</TableHead>
              <TableHead className="hidden sm:table-cell">Type</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Due</TableHead>
              <TableHead className="text-right"><span className="sr-only">Actions</span></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((t) => (
              <TableRow key={`${t.kind}:${t.id}`} data-testid="renewal-task" data-kind={t.kind}>
                <TableCell className="max-w-[18rem]">
                  <span className="flex items-center gap-2">
                    {t.kind === 'guest' ? (
                      <UserRound className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                    ) : (
                      <RefreshCcw className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                    )}
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{t.title}</span>
                      <span className="block truncate text-xs text-muted-foreground">{t.subtitle}</span>
                      {t.kind === 'guest' && <GuestTaskFacts t={t} />}
                    </span>
                  </span>
                </TableCell>
                <TableCell className="hidden sm:table-cell">
                  {t.kind === 'guest' ? 'Guest renewal' : t.kind === 'owner' ? 'Owner replacement' : 'Workspace renewal'}
                </TableCell>
                <TableCell>
                  <StatusIndicator tone={renewalTone(t.status)}>{t.status}</StatusIndicator>
                  {t.locked && (
                    <span className="mt-0.5 block text-[11px] font-medium text-destructive" data-testid="renewal-task-lock">
                      {t.lockStatus}
                    </span>
                  )}
                </TableCell>
                <TableCell className="tabular-nums">{day(t.due)}</TableCell>
                <TableCell className="text-right">
                  <Button size="sm" onClick={() => openWithTarget(navigate, t.view, t.target)} data-testid="renewal-open">
                    {t.kind === 'owner' ? 'Nominate' : t.status === 'Renewal Pending' ? 'Continue' : 'Renew'}
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </section>
  )
}

/** A guest renewal's facts on the task: sign-in (or why it's unknown), workspaces, sponsors, invitation, deadline. */
function GuestTaskFacts({ t }: { t: RenewalTask }) {
  const sign = !t.signInAvailable
    ? 'Last sign-in unavailable (not treated as inactivity)'
    : t.lastSignIn
      ? `Last sign-in ${day(t.lastSignIn)} (${t.inactiveDays} days ago)`
      : 'No sign-in recorded'
  return (
    <span className="block text-[11px] text-muted-foreground" data-testid="guest-task-facts">
      <span className={t.inactive ? 'font-medium text-destructive' : undefined}>{sign}{t.inactive ? ' · Inactive' : ''}</span>
      {' · '}
      {t.workspaceCount ?? 0} workspace{t.workspaceCount === 1 ? '' : 's'}
      {t.workspaces && t.workspaces.length > 0 ? ` (${t.workspaces.join(', ')})` : ''}
      {' · '}Sponsors {t.primarySponsor || 'none'} / {t.secondarySponsor || 'none'}
      {' · '}Invitation {t.invitation || 'unknown'}
      {t.due ? ` · Deadline ${day(t.due)}` : ''}
      {t.recoveryUntil ? ` · Recovery until ${day(t.recoveryUntil)}` : ''}
    </span>
  )
}
