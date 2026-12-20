'use client'

/**
 * Service Administration → Policies: the one policy catalogue (`app.domain.policy.CATALOGUE`), for
 * both themes. Every rule with its enabled status, severity, applicability and remediation, as the
 * governance service applies it at request and on live workspaces. Optional governance questions
 * are listed apart: they are never violations.
 */

import { Info } from 'lucide-react'

import type { CataloguePolicy } from '@/lib/api/governance'
import { usePolicyCatalogue } from '@/components/shared/governance/use-policy-switches'
import { StatusIndicator } from '@/components/shared/status'
import { Switch } from '@/components/ui/switch'
import { LoadingRows } from '@/components/shared/governance/kit-page'

const TONE: Record<string, 'danger' | 'warning' | 'neutral' | 'info'> = {
  High: 'danger', Blocking: 'danger', Medium: 'warning', Low: 'neutral', Info: 'info',
}

function Rows({ items, toggle, control }: {
  items: CataloguePolicy[]
  toggle: (p: CataloguePolicy) => void
  control: (p: CataloguePolicy) => { disabled: boolean; title: string }
}) {
  return (
    <div className="overflow-x-auto rounded-lg border border-border/70">
      <table className="w-full min-w-[56rem] text-left text-[13px]">
        <thead className="bg-muted/50 text-xs text-muted-foreground">
          <tr>
            <th className="px-3 py-2 font-medium">Policy</th>
            <th className="px-3 py-2 font-medium">Severity</th>
            <th className="px-3 py-2 font-medium">Applies to</th>
            <th className="px-3 py-2 font-medium">Evaluated</th>
            <th className="px-3 py-2 font-medium">Remediation</th>
            <th className="px-3 py-2 font-medium">Enabled</th>
          </tr>
        </thead>
        <tbody>
          {items.map((p) => {
            const c = control(p)
            return (
              <tr key={p.code} className="border-t border-border/60 align-top" data-testid={`policy-${p.code}`}>
                <td className="px-3 py-2">
                  <span className="font-medium text-foreground">{p.code} · {p.name}</span>
                  <p className="text-muted-foreground">{p.description}</p>
                </td>
                <td className="px-3 py-2"><StatusIndicator tone={TONE[p.severity] ?? 'neutral'}>{p.severity}</StatusIndicator></td>
                <td className="px-3 py-2 text-foreground/90">{p.appliesTo}</td>
                <td className="px-3 py-2 text-foreground/90">{p.evaluated}</td>
                <td className="px-3 py-2 text-foreground/90">{p.remediation}</td>
                <td className="px-3 py-2">
                  <span className="flex items-center gap-2" title={c.title}>
                    <Switch checked={p.enabled} disabled={c.disabled} onCheckedChange={() => toggle(p)} aria-label={`${p.code} enabled`} data-testid={`policy-switch-${p.code}`} />
                    <span className="text-xs text-muted-foreground">{p.switchable ? (p.enabled ? 'On' : 'Off') : 'Always on'}</span>
                  </span>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

export function PolicyCatalogue() {
  const { catalogue, loaded, canChange, toggle, control, error } = usePolicyCatalogue()
  const rules = catalogue.filter((p) => p.kind !== 'question')
  const questions = catalogue.filter((p) => p.kind === 'question')
  return (
    <section className="flex flex-col gap-4" data-testid="policy-catalogue">
      {error && <p className="text-sm text-destructive">{error}</p>}
      {!loaded && !error && <LoadingRows rows={4} />}
      {loaded && (
        <>
          <Rows items={rules} toggle={toggle} control={control} />
          {questions.length > 0 && (
            <div className="flex flex-col gap-2" data-testid="policy-questions">
              <h2 className="text-sm font-semibold text-foreground">Optional governance questions</h2>
              <p className="text-[13px] text-muted-foreground">
                Answered when a workspace is created. An unanswered one is shown on the workspace as outstanding, in neutral styling: it is never a policy violation.
              </p>
              <Rows items={questions} toggle={toggle} control={control} />
            </div>
          )}
          <p className="flex items-start gap-2 rounded-lg border border-border bg-muted/40 px-4 py-2.5 text-[13px] text-foreground/80" data-testid="policy-catalogue-note">
            <Info className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
            <span>
              These are the rules the governance service applies. A switch takes effect at once, both for new workspace requests and for the violations shown on existing workspaces. Two valid Business Owners and the required controls are always applied.
              {canChange ? '' : ' Only a Service Administrator can change them.'} Workspace Administrators and Business Owners resolve violations from Policy Violations or the workspace; they can’t change these rules.
            </span>
          </p>
        </>
      )}
    </section>
  )
}
