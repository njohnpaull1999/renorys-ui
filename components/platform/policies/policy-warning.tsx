'use client'

import { TriangleAlert } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { describeSource, type Violation } from '@/lib/platform/sample-policies'

/**
 * The integration point with Workspace Governance: how a workspace's detail
 * page shows an unresolved policy breach. It is not wired into the live
 * workspace page yet (there is no policy engine to feed it); it is shown in
 * the Policies module as a preview of the design.
 */
export function WorkspacePolicyWarning({ violations, lastDetected }: { violations: Violation[]; lastDetected: string }) {
  if (violations.length === 0) return null
  const policy = violations[0].policy
  return (
    <section
      role="alert"
      className="flex flex-col gap-3 rounded-xl border border-warning/40 bg-warning-muted/50 p-4"
      data-testid="workspace-policy-warning"
    >
      <div className="flex items-start gap-3">
        <TriangleAlert className="mt-0.5 size-5 shrink-0 text-warning" aria-hidden />
        <div className="flex flex-col">
          <h3 className="text-sm font-semibold text-foreground">Information Barrier — Review required</h3>
          <p className="text-[13px] text-muted-foreground">
            {violations.length} restricted {violations.length === 1 ? 'identity' : 'identities'} detected
          </p>
        </div>
      </div>
      <ul className="flex flex-col gap-2 pl-8">
        {violations.map((v) => (
          <li key={v.id} className="text-[13px]">
            <span className="font-semibold text-foreground">{v.user}</span>
            <span className="text-muted-foreground"> · Restricted division: {v.restrictedDivision}</span>
            <span className="block text-muted-foreground">Access source: {describeSource(v.source)}</span>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center justify-between gap-2 pl-8 text-xs text-muted-foreground">
        <span>
          Policy: <span className="font-medium text-foreground">{policy}</span> · Last detected{' '}
          {new Date(lastDetected).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}
        </span>
        <span className="flex gap-2">
          <Button size="sm" variant="outline" className="bg-card" disabled title="Preview: no policy engine yet">
            Review
          </Button>
          <Button size="sm" variant="outline" className="bg-card" disabled title="Preview: no policy engine yet">
            Resolve
          </Button>
          <Button size="sm" variant="ghost" className="text-primary" disabled title="Preview: no policy engine yet">
            View policy
          </Button>
        </span>
      </div>
    </section>
  )
}
