'use client'

import type { LucideIcon } from 'lucide-react'
import { ChevronRight, CircleCheck } from 'lucide-react'

import { cn } from '@/lib/utils'
import { ConceptIcon as I } from '@/lib/icons'
import type { Workspace } from '@/lib/view-models'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Panel } from '@/components/shared/panel'
import type { Tone } from '@/components/shared/status'
import { useOpenWorkspace } from '@/components/shared/workspace-navigation'

type Kind = 'violation' | 'approval' | 'certification' | 'archive'

interface AttentionItem {
  key: string
  kind: Kind
  workspaceId: string
  workspace: string
  reason: string
  /** Short status for the row's status column. */
  status: string
  when: string | null
  intent: 'manage' | 'review'
}

const kindView: Record<Kind, { label: string; icon: LucideIcon; tone: Tone; action: string }> = {
  violation: { label: 'Policy violation', icon: I.violation, tone: 'danger', action: 'Remediate' },
  approval: { label: 'Pending approval', icon: I.approval, tone: 'warning', action: 'Review' },
  certification: { label: 'Certification due', icon: I.certification, tone: 'governance', action: 'Review' },
  archive: { label: 'Archive candidate', icon: I.archive, tone: 'neutral', action: 'Review' },
}

const toneText: Partial<Record<Tone, string>> = {
  danger: 'text-destructive',
  warning: 'text-warning',
  governance: 'text-governance',
}

const iconTint: Partial<Record<Tone, string>> = {
  danger: 'bg-destructive-muted text-destructive',
  warning: 'bg-warning-muted text-warning',
  governance: 'bg-governance-muted text-governance',
}

const order: Record<Kind, number> = { violation: 0, approval: 1, certification: 2, archive: 3 }

/**
 * What needs the user's attention, derived from their own workspaces as the
 * service reports them: policy violations and unapplied controls, requests
 * awaiting approval, and certifications that are due. Nothing is counted
 * that isn't in the data.
 */
export function attentionItems(workspaces: Workspace[]): AttentionItem[] {
  const items: AttentionItem[] = []
  for (const w of workspaces) {
    if (w.status === 'Policy Violation' || w.controlGaps.length > 0) {
      const issues = w.controlGaps.length || 1
      items.push({
        key: `${w.id}:violation`,
        kind: 'violation',
        workspaceId: w.id,
        workspace: w.name,
        reason:
          w.controlGaps.length > 0
            ? `Not applied: ${w.controlGaps.map((g) => g.label).join('; ')}`
            : 'Workspace is in policy violation',
        status: `${issues} ${issues === 1 ? 'issue' : 'issues'}`,
        when: null,
        intent: 'manage',
      })
    }
    if (w.status === 'Awaiting Approval') {
      items.push({
        key: `${w.id}:approval`,
        kind: 'approval',
        workspaceId: w.id,
        workspace: w.name,
        reason: 'Second-person approval',
        status: 'Awaiting',
        when: null,
        intent: 'review',
      })
    }
    if (w.status === 'Certification Due') {
      items.push({
        key: `${w.id}:certification`,
        kind: 'certification',
        workspaceId: w.id,
        workspace: w.name,
        reason: 'Ownership and access recertification',
        status: 'Due',
        when: w.certificationDue,
        intent: 'review',
      })
    }
  }
  for (const w of workspaces) {
    // Suggested to owners only: they're the ones who can archive it (spec R5.2).
    if (w.archiveCandidate && (w.role === 'Owner' || w.role === 'Secondary Owner')) {
      const since = w.lastActivityAt
        ? new Date(w.lastActivityAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
        : null
      items.push({
        key: `${w.id}:archive`,
        kind: 'archive',
        workspaceId: w.id,
        workspace: w.name,
        reason: since ? `No activity since ${since}` : 'No recent activity',
        status: 'Suggested',
        when: null,
        intent: 'manage',
      })
    }
  }
  return items.sort((a, b) => order[a.kind] - order[b.kind])
}

const LIMIT = 5

/**
 * An action queue: one line per item — what kind, which workspace and why,
 * its status, when. The whole row opens the matching flow.
 */
export function NeedsAttention({
  workspaces,
  loading,
  onStart,
  onViewAll,
}: {
  workspaces: Workspace[]
  loading: boolean
  onStart: (intent: string) => void
  onViewAll: () => void
}) {
  const openWorkspace = useOpenWorkspace()
  const items = attentionItems(workspaces)
  const shown = items.slice(0, LIMIT)

  return (
    <Panel
      title="Needs your attention"
      testId="needs-attention"
      flush
      action={
        items.length > 0 && (
          <Button variant="link" size="sm" onClick={onViewAll} className="h-auto px-0 text-xs">
            View all ({items.length})
            <ChevronRight data-icon="inline-end" />
          </Button>
        )
      }
    >
      {loading ? (
        <div className="flex flex-col gap-2 px-4 pb-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-7 w-full" />
          ))}
        </div>
      ) : shown.length === 0 ? (
        <div className="flex items-center gap-2 border-t border-border/70 px-4 py-4 text-[13px] text-muted-foreground">
          <CircleCheck className="size-4 text-success" aria-hidden />
          Nothing needs your attention. Your workspaces are within policy.
        </div>
      ) : (
        <ul className="px-4 pb-1">
          {shown.map((item) => {
            const view = kindView[item.kind]
            const Icon = view.icon
            return (
              <li key={item.key} className="border-t border-border/60 first:border-t-0">
                <button
                  type="button"
                  data-testid="attention-item"
                  onClick={() => (item.intent === 'manage' ? openWorkspace(item.workspaceId) : onStart(item.intent))}
                  aria-label={`${view.action}: ${view.label}, ${item.workspace}`}
                  className="grid w-full grid-cols-[9.5rem_minmax(0,1fr)_auto] items-center gap-x-4 py-2 text-left transition-colors duration-150 hover:bg-muted/30 focus-visible:bg-muted/40 focus-visible:outline-none md:grid-cols-[9.5rem_minmax(0,1fr)_5.5rem_4.5rem]"
                >
                  <span className={cn('flex items-center gap-2.5 text-[13px] font-medium', toneText[view.tone])}>
                    <span
                      className={cn('flex size-6 shrink-0 items-center justify-center rounded-md', iconTint[view.tone])} // design-ok: semantic row icon, as the metric tiles
                      aria-hidden
                    >
                      <Icon className="size-3.5" />
                    </span>
                    <span className="truncate">{view.label}</span>
                  </span>
                  <span className="truncate text-[12.5px] text-foreground/85">
                    {item.workspace} – {item.reason}
                  </span>
                  <span className={cn('text-xs font-medium tabular-nums', toneText[view.tone])}>
                    {item.status}
                  </span>
                  <span className="hidden text-right text-xs tabular-nums text-muted-foreground md:block">
                    {item.when ?? ''}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </Panel>
  )
}
