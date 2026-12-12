'use client'

/**
 * Who has access to a workspace, read only, for reviewing it (Part 6, addendum A, sections 4 and 5).
 *
 * The same grouping as Manage Workspaces (`access-sections.ts`): RENORYS's Business Owners apart from
 * the actual Microsoft 365 permissions, and each group expandable in place, nested groups included
 * (`GroupTree`). Nothing here changes access: the review records decisions, and changes are made in
 * Manage Workspaces as before. Read only when opened.
 */

import { useEffect, useState } from 'react'
import { ChevronRight, ShieldAlert, User, Users } from 'lucide-react'

import { ApiError, getWorkspaceAccess } from '@/lib/api/client'
import type { WorkspaceAccess } from '@/lib/api/types'
import { cn } from '@/lib/utils'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import { ACCESS_SECTIONS, businessOwnerRows } from '@/components/shared/workspace-access/access-sections'
import { GroupTree } from '@/components/shared/workspace-access/group-tree'

export function AccessOverview({ workspaceId }: { workspaceId: string }) {
  const [access, setAccess] = useState<WorkspaceAccess | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [open, setOpen] = useState<Set<string>>(() => new Set())

  useEffect(() => {
    const controller = new AbortController()
    setAccess(null)
    setError(null)
    getWorkspaceAccess(workspaceId, controller.signal)
      .then(setAccess)
      .catch((cause) => {
        if (!controller.signal.aborted) {
          setError(cause instanceof ApiError ? cause.message : 'Who has access couldn’t be read.')
        }
      })
    return () => controller.abort()
  }, [workspaceId])

  if (error) {
    return (
      <p className="flex items-center gap-2 text-xs text-muted-foreground">
        <ShieldAlert className="size-3.5" aria-hidden /> {error}
      </p>
    )
  }
  if (!access) return <Skeleton className="h-24 w-full" />

  const owners = businessOwnerRows(access)
  return (
    <div className="flex flex-col gap-3" data-testid="access-overview">
      {!access.live && (
        <p className="text-xs text-muted-foreground">
          Microsoft 365 couldn’t be read; this is RENORYS’s own record. {access.note}
        </p>
      )}
      {owners.length > 0 && (
        <section className="flex flex-col gap-1" data-testid="access-section-business-owners">
          <h5 className="text-xs font-medium text-foreground">
            RENORYS Business Owners · {owners.length}{' '}
            <span className="font-normal text-muted-foreground">(accountable in RENORYS; not a Microsoft 365 permission)</span>
          </h5>
          <ul className="flex flex-col rounded-md border border-border">
            {owners.map((r) => (
              <li key={r.upn} className="flex flex-wrap items-center gap-2 px-3 py-1.5 text-sm" data-testid="business-owner">
                <User className="size-3.5 text-muted-foreground" aria-hidden />
                <span className="text-foreground">{r.displayName}</span>
                <span className="text-xs text-muted-foreground">{r.holds}</span>
                <Badge variant="secondary" className="ml-auto">{r.position} Business Owner</Badge>
              </li>
            ))}
          </ul>
        </section>
      )}
      {ACCESS_SECTIONS.map(({ key: section, title, hint, match }) => {
        const entries = access.entries.filter(match)
        if (entries.length === 0) return null
        return (
          <section key={section} className="flex flex-col gap-1" data-testid={`access-section-${section}`}>
            <h5 className="text-xs font-medium text-foreground">
              {title} · {entries.length} <span className="font-normal text-muted-foreground">({hint})</span>
            </h5>
            <ul className="flex flex-col rounded-md border border-border">
              {entries.map((e) => {
                const key = `${e.principal.id}-${e.source}`
                const isGroup = e.principal.kind === 'group'
                const isOpen = open.has(key)
                const row = (
                  <>
                    {isGroup ? (
                      <Users className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                    ) : (
                      <User className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                    )}
                    <span className="truncate text-foreground">{e.principal.displayName}</span>
                    <span className="truncate text-xs text-muted-foreground">
                      {e.principal.email ?? e.principal.groupType ?? ''}
                    </span>
                    {e.principal.guest && <Badge variant="outline">Guest</Badge>}
                    <Badge variant="secondary" className="ml-auto shrink-0">{e.role}</Badge>
                  </>
                )
                return (
                  <li key={key} className="flex flex-col border-b border-border last:border-b-0" data-testid="access-entry">
                    {isGroup ? (
                      <button
                        type="button"
                        className="flex items-center gap-2 px-3 py-1.5 text-left text-sm hover:bg-muted/40"
                        aria-expanded={isOpen}
                        aria-label={`${isOpen ? 'Hide' : 'Show'} who is in ${e.principal.displayName}`}
                        onClick={() =>
                          setOpen((prev) => {
                            const next = new Set(prev)
                            if (next.has(key)) next.delete(key)
                            else next.add(key)
                            return next
                          })
                        }
                        data-testid="access-group-toggle"
                      >
                        <ChevronRight className={cn('size-3.5 shrink-0 transition-transform', isOpen && 'rotate-90')} aria-hidden />
                        {row}
                      </button>
                    ) : (
                      <div className="flex items-center gap-2 px-3 py-1.5 pl-8 text-sm">{row}</div>
                    )}
                    {isGroup && isOpen && (
                      <div className="border-t border-border bg-muted/20">
                        <GroupTree workspaceId={workspaceId} groupRef={e.principal.id} access={access} />
                      </div>
                    )}
                  </li>
                )
              })}
            </ul>
          </section>
        )
      })}
    </div>
  )
}
