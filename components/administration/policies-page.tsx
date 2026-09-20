'use client'

/**
 * Policies — administrative mock.
 *
 * Deliberately static: renders a fixed, in-file list of governance policy
 * rules with a client-side enabled/disabled toggle only. Nothing here calls
 * the API — the real policy engine lives in `app/domain/policy.py` and is
 * evaluated server-side on every workspace request. This page previews what
 * an administration surface over that ruleset could look like.
 */

import { useState } from 'react'
import {
  ChevronDown,
  Info,
  ScrollText,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react'

import { cn } from '@/lib/utils'
import { Badge } from '@/components/ui/badge'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { SectionHeader } from '@/components/shared/section-header'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'

type Severity = 'Blocking' | 'Warning'

interface MockPolicy {
  id: string
  code: string
  title: string
  description: string
  severity: Severity
  appliesTo: string
  enabled: boolean
}

const initialPolicies: MockPolicy[] = [
  {
    id: 'pol-sconf-no-guest',
    code: 'POL-001',
    title: 'Strictly Confidential blocks guest access',
    description: 'A workspace classified Strictly Confidential may not enable Any Guest external sharing, regardless of workspace type.',
    severity: 'Blocking',
    appliesTo: 'All workspace types',
    enabled: true,
  },
  {
    id: 'pol-deal-code-required',
    code: 'POL-002',
    title: 'Deal sites require a deal code',
    description: 'GADD and Five Arrows deal sites must carry a recognised deal code before they can be provisioned.',
    severity: 'Blocking',
    appliesTo: 'GADD Deal Site · Five Arrows Deal Site',
    enabled: true,
  },
  {
    id: 'pol-secondary-owner',
    code: 'POL-003',
    title: 'Confidential and above require a secondary owner',
    description: 'A single point of ownership on a Confidential or Strictly Confidential workspace is treated as a segregation-of-duties gap.',
    severity: 'Warning',
    appliesTo: 'Confidential · Strictly Confidential',
    enabled: true,
  },
  {
    id: 'pol-external-domain-allowlist',
    code: 'POL-004',
    title: 'Approved Domains must be named explicitly',
    description: 'External Collaboration workspaces using Approved Domains sharing must list the counterparty domain rather than leaving it open-ended.',
    severity: 'Blocking',
    appliesTo: 'External Collaboration',
    enabled: true,
  },
  {
    id: 'pol-certification-cadence',
    code: 'POL-005',
    title: 'Certification review cadence',
    description: 'Every workspace must complete an access certification within the interval set for its sensitivity — 90 days for Strictly Confidential, 180 for Confidential, 365 for Internal.',
    severity: 'Warning',
    appliesTo: 'All workspace types',
    enabled: true,
  },
  {
    id: 'pol-retention-floor',
    code: 'POL-006',
    title: 'Minimum retention by division',
    description: 'Five Arrows workspaces may not set retention below 10 years; all others below 5, regardless of what the template proposes.',
    severity: 'Blocking',
    appliesTo: 'All workspace types',
    enabled: false,
  },
]

const severityStyle: Record<Severity, string> = {
  Blocking: 'border-destructive/20 bg-destructive/10 text-destructive',
  Warning: 'border-warning-muted bg-warning-muted/60 text-warning-foreground',
}

export function PoliciesPage() {
  const [policies, setPolicies] = useState(initialPolicies)
  const [expanded, setExpanded] = useState<string | null>(null)

  function toggle(id: string) {
    setPolicies((prev) =>
      prev.map((p) => (p.id === id ? { ...p, enabled: !p.enabled } : p)),
    )
  }

  const blockingCount = policies.filter((p) => p.severity === 'Blocking' && p.enabled).length
  const warningCount = policies.filter((p) => p.severity === 'Warning' && p.enabled).length

  return (
    <div className="flex flex-1 flex-col gap-6 p-6">
      <SectionHeader
        title="Governance Policies"
        description="The rules the policy engine checks a workspace request against. Preview only — toggling here does not affect provisioning."
      />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Card size="sm" className="ring-1 ring-foreground/10">
          <CardContent className="flex items-center gap-3">
            <span className="flex size-8 items-center justify-center rounded-md border border-destructive/20 bg-destructive/10 text-destructive">
              <ShieldAlert className="size-4" />
            </span>
            <div className="flex flex-col">
              <span className="text-lg font-semibold text-foreground">{blockingCount}</span>
              <span className="text-xs text-muted-foreground">Blocking rules active</span>
            </div>
          </CardContent>
        </Card>
        <Card size="sm" className="ring-1 ring-foreground/10">
          <CardContent className="flex items-center gap-3">
            <span className="flex size-8 items-center justify-center rounded-md border border-warning-muted bg-warning-muted/60 text-warning-foreground">
              <Info className="size-4" />
            </span>
            <div className="flex flex-col">
              <span className="text-lg font-semibold text-foreground">{warningCount}</span>
              <span className="text-xs text-muted-foreground">Warning rules active</span>
            </div>
          </CardContent>
        </Card>
        <Card size="sm" className="ring-1 ring-foreground/10">
          <CardContent className="flex items-center gap-3">
            <span className="flex size-8 items-center justify-center rounded-md border border-border bg-muted text-muted-foreground">
              <ScrollText className="size-4" />
            </span>
            <div className="flex flex-col">
              <span className="text-lg font-semibold text-foreground">{policies.length}</span>
              <span className="text-xs text-muted-foreground">Total rules defined</span>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card className="ring-1 ring-foreground/10">
        <CardHeader>
          <CardTitle>Rules</CardTitle>
          <CardDescription>
            Ordered as the engine evaluates them — blocking rules stop provisioning; warnings surface but do not block.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-0 divide-y divide-border p-0">
          {policies.map((p) => (
            <div key={p.id} className="flex flex-col px-4 py-3">
              <div className="flex items-start justify-between gap-3">
                <button
                  onClick={() => setExpanded((e) => (e === p.id ? null : p.id))}
                  className="flex flex-1 items-start gap-3 text-left"
                >
                  <ChevronDown
                    className={cn(
                      'mt-0.5 size-4 shrink-0 text-muted-foreground transition-transform',
                      expanded === p.id && 'rotate-180',
                    )}
                  />
                  <div className="flex flex-col gap-0.5">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[0.7rem] text-muted-foreground">{p.code}</span>
                      <span className="text-sm font-medium text-foreground">{p.title}</span>
                    </div>
                    <span className="text-xs text-muted-foreground">{p.appliesTo}</span>
                    {expanded === p.id && (
                      <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
                        {p.description}
                      </p>
                    )}
                  </div>
                </button>

                <div className="flex shrink-0 items-center gap-2">
                  <span
                    className={cn(
                      'inline-flex h-6 items-center gap-1.5 rounded-full border px-2 text-xs font-medium whitespace-nowrap',
                      severityStyle[p.severity],
                    )}
                  >
                    {p.severity === 'Blocking' ? (
                      <ShieldAlert className="size-3" />
                    ) : (
                      <Info className="size-3" />
                    )}
                    {p.severity}
                  </span>

                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <button
                          role="switch"
                          aria-checked={p.enabled}
                          aria-label={`${p.enabled ? 'Disable' : 'Enable'} ${p.title}`}
                          onClick={() => toggle(p.id)}
                          className={cn(
                            'relative h-5 w-9 shrink-0 rounded-full border transition-colors',
                            p.enabled
                              ? 'border-primary/30 bg-primary'
                              : 'border-border bg-muted',
                          )}
                        />
                      }
                    >
                      <span
                        className={cn(
                          'absolute top-0.5 size-3.5 rounded-full bg-card shadow-sm transition-transform',
                          p.enabled ? 'translate-x-[1.15rem]' : 'translate-x-0.5',
                        )}
                      />
                    </TooltipTrigger>
                    <TooltipContent>
                      {p.enabled ? 'Enabled' : 'Disabled'} · preview only, not wired to the policy engine
                    </TooltipContent>
                  </Tooltip>
                </div>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      <div className="flex items-center gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
        <ShieldCheck className="size-3.5 shrink-0" />
        This is a static preview. The rules actually enforced live in the
        governance service and are evaluated on every workspace request —
        toggles here have no effect on them.
      </div>
    </div>
  )
}
