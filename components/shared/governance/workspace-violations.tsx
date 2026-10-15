'use client'

import { useEffect, useState } from 'react'
import { TriangleAlert } from 'lucide-react'

import { isApiConfigured } from '@/lib/api/client'
import { getViolations, type Violation } from '@/lib/api/governance'
import { useShellNavigation } from '@/components/app-shell/app-shell'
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

/** The violations, worst first, with what to do and a link to Policy Violations. */
export function WorkspaceViolationsBanner({ violations }: { violations: Violation[] }) {
  const navigate = useShellNavigation()
  if (violations.length === 0) return null
  return (
    <section
      aria-label="Policy violations"
      className="rounded-xl border border-destructive/30 bg-destructive-muted/40 px-5 py-3"
      data-testid="workspace-violations"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-sm font-semibold text-destructive">
          <TriangleAlert className="size-4" aria-hidden />
          {violations.length === 1 ? '1 policy violation' : `${violations.length} policy violations`}
        </p>
        <Button size="sm" variant="outline" onClick={() => navigate('policy-violations')}>
          Open Policy Violations
        </Button>
      </div>
      <ul className="mt-2 flex flex-col gap-2">
        {violations.map((v) => (
          <li key={v.id} className="text-sm">
            <span className="font-medium text-foreground">
              {v.ruleId} · {v.rule}
            </span>
            <span className="text-muted-foreground"> ({v.severity})</span>
            <p className="text-muted-foreground">{v.detail}</p>
            {v.remedy && <p className="text-xs text-foreground/80">What to do: {v.remedy}</p>}
          </li>
        ))}
      </ul>
    </section>
  )
}
