'use client'

import { useCallback, useEffect, useState } from 'react'
import { ArrowLeft, CircleHelp, TriangleAlert } from 'lucide-react'

import { isApiConfigured } from '@/lib/api/client'
import { getQuestions, getViolations, type GovernanceQuestion, type Violation } from '@/lib/api/governance'
import { openDetail, setLifecycleTarget, setReturnTo } from '@/lib/lifecycle-target'
import { cn } from '@/lib/utils'
import { useShellNavigation } from '@/components/app-shell/app-shell'
import { useOpenWorkspace } from '@/components/shared/workspace-navigation'
import { Button } from '@/components/ui/button'

/**
 * One workspace's open policy violations (GET /governance/violations?workspaceId=),
 * other than control gaps, which Manage Workspace already shows in its own dialog.
 * Guests on a Strictly Confidential site (POL-001), for example.
 */
export function useWorkspaceViolations(workspaceId: string): Violation[] {
  const [items, setItems] = useState<Violation[]>([])
  useEffect(() => {
    if (!isApiConfigured) return
    const controller = new AbortController()
    getViolations(controller.signal, workspaceId)
      .then((list) => setItems(list.filter((v) => v.ruleId !== 'CTRL')))
      .catch(() => setItems([]))
    return () => controller.abort()
  }, [workspaceId])
  return items
}

/** One workspace's unanswered optional governance questions: never violations. */
export function useWorkspaceQuestions(workspaceId: string): GovernanceQuestion[] {
  const [items, setItems] = useState<GovernanceQuestion[]>([])
  useEffect(() => {
    if (!isApiConfigured) return
    const controller = new AbortController()
    getQuestions(workspaceId, controller.signal).then(setItems).catch(() => setItems([]))
    return () => controller.abort()
  }, [workspaceId])
  return items
}

/** The action Manage Workspace opens for "Review access" on a guest violation: only what guests can reach. */
export const REVIEW_GUESTS = 'review-guests'

/** What a violation asks Manage Workspace to open: its own action, or the guest list for the guest rules. */
export function manageAction(v: Violation): string | null {
  const guestRule = v.ruleId === 'POL-001' || v.ruleId === 'GUEST'
  return guestRule && v.action?.kind === 'access' ? REVIEW_GUESTS : (v.action?.kind ?? null)
}

/**
 * Opens a violation's corrective action from anywhere (Policy Violations, My Tasks): the workspace on
 * the right tab with the right dialog for an owner, Workspace Renewal for a recertification, or
 * Workspace Renewal & Ownership for a Workspaces Administrator. `returnTo` is the page (view id) to
 * come back to once it is done.
 */
export function useOpenViolation() {
  const navigate = useShellNavigation()
  const openWorkspace = useOpenWorkspace()
  return useCallback(
    (v: Violation, returnTo: string) => {
      const a = v.action
      if (a?.kind === 'oversight') {
        setReturnTo('workspace-oversight', returnTo)
        setLifecycleTarget('workspace-oversight', v.workspaceId)
        navigate('workspace-oversight')
      } else if (a?.view === 'workspace-renewal') {
        openDetail(navigate, 'workspace-renewal', v.workspaceId, { view: 'policy-violations', label: 'Policy Violations', section: 'SharePoint & Teams Governance' })
      } else {
        openWorkspace(v.workspaceId, null, { tab: a?.tab ?? null, action: manageAction(v), returnTo })
      }
    },
    [navigate, openWorkspace],
  )
}

const SEVERITY_TEXT: Record<string, string> = {
  High: 'text-destructive',
  Medium: 'text-warning',
  Low: 'text-muted-foreground',
}

/**
 * The workspace's violations, worst first, each with its corrective action (`onAction`, handled by
 * the workspace page itself). Red only when a High severity violation is open; Medium and Low are
 * shown in amber. Optional questions are a separate, neutral panel.
 */
export function WorkspaceViolationsBanner({
  violations,
  questions = [],
  onAction,
}: {
  violations: Violation[]
  questions?: GovernanceQuestion[]
  onAction?: (v: Violation) => void
}) {
  if (violations.length === 0 && questions.length === 0) return null
  const high = violations.some((v) => v.severity === 'High')
  return (
    <div className="flex flex-col gap-2">
      {violations.length > 0 && (
        <section
          aria-label="Policy violations"
          className={cn(
            'rounded-xl border px-5 py-3',
            high ? 'border-destructive/30 bg-destructive-muted/40' : 'border-warning/40 bg-warning-muted/40',
          )}
          data-testid="workspace-violations"
          data-severity={high ? 'high' : 'lower'}
        >
          <p className={cn('flex items-center gap-2 text-sm font-semibold', high ? 'text-destructive' : 'text-warning')}>
            <TriangleAlert className="size-4" aria-hidden />
            {violations.length === 1 ? '1 policy violation' : `${violations.length} policy violations`}
          </p>
          <ul className="mt-2 flex flex-col gap-2">
            {violations.map((v) => (
              <li key={v.id} className="flex flex-wrap items-start justify-between gap-2 text-sm" data-testid={`violation-${v.ruleId}`}>
                <div className="min-w-0 flex-1">
                  <span className="font-medium text-foreground">{v.rule}</span>
                  <span className={cn('ml-1 text-xs font-medium', SEVERITY_TEXT[v.severity])}>({v.severity})</span>
                  <p className="text-muted-foreground">{v.detail}</p>
                  {v.remedy && <p className="text-xs text-foreground/80">What to do: {v.remedy}</p>}
                </div>
                {v.action && onAction && (
                  <Button size="sm" variant={v.severity === 'High' ? 'default' : 'outline'} onClick={() => onAction(v)} data-testid={`violation-action-${v.action.kind}`}>
                    {v.action.label}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      {questions.length > 0 && (
        <section aria-label="Outstanding governance questions" className="rounded-xl border border-border bg-muted/40 px-5 py-3" data-testid="workspace-questions">
          <p className="flex items-center gap-2 text-sm font-medium text-foreground">
            <CircleHelp className="size-4 text-muted-foreground" aria-hidden />
            Outstanding governance questions (optional)
          </p>
          <ul className="mt-1.5 flex flex-col gap-1 text-[13px] text-muted-foreground">
            {questions.map((q) => (
              <li key={q.code} data-testid={`question-${q.code}`}>
                <span className="text-foreground/90">{q.question}:</span> {q.detail} {q.remedy}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}

/** A link back to the page a corrective action was opened from. */
export function ReturnLink({ to, label }: { to: string | null | undefined; label: string }) {
  const navigate = useShellNavigation()
  if (!to) return null
  return (
    // The same Back button as the renewal detail pages (`DetailBackBar`), in every theme.
    <Button variant="outline" size="sm" className="self-start" onClick={() => navigate(to)} data-testid="return-link">
      <ArrowLeft className="size-4" aria-hidden /> Back to {label}
    </Button>
  )
}
