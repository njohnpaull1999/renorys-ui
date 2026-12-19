'use client'
// Polaris Classic: the origin/master version of components/administration/policies-page.tsx, kept for the Classic theme.

/**
 * Policies: the governance catalogue. POL-001 to POL-004 switch the policy
 * engine's rules (GET/PUT /governance/policies, `usePolicySwitches`); the
 * others are shown for reference.
 */

import { useState } from 'react'
import {
  ChevronDown,
  ShieldCheck,
} from 'lucide-react'

import { cn } from '@/lib/utils'

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { SectionHeader } from '@/components/shared/section-header'
import { usePolicySwitches } from '@/components/shared/governance/use-policy-switches'
import { Stat } from '@/components/classic/shared/stat'
import { ToneBadge } from '@/components/classic/shared/status'
import { Switch } from '@/components/ui/switch'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { LifecyclePolicySection } from '@/components/shared/lifecycle/lifecycle-policy-section'
import { isApiConfigured } from '@/lib/api/client'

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
    title: 'Strictly Confidential is internal-only',
    description: 'A Strictly Confidential workspace may not share externally or give guests access, whatever its type. External Collaboration is the exception: it is labelled External Limited and shared with existing guests.',
    severity: 'Blocking',
    appliesTo: 'All workspace types except External Collaboration',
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
    description: 'Deal sites (GADD and Five Arrows) and all other workspaces keep 7 years; none may set retention below 5, regardless of what the template proposes.',
    severity: 'Blocking',
    appliesTo: 'All workspace types',
    enabled: false,
  },
]

export function PoliciesPage() {
  const { policies, toggle, control, error: switchError } = usePolicySwitches(initialPolicies)
  const [expanded, setExpanded] = useState<string | null>(null)

  const blockingCount = policies.filter((p) => p.severity === 'Blocking' && p.enabled).length
  const warningCount = policies.filter((p) => p.severity === 'Warning' && p.enabled).length

  return (
    <div className="flex flex-1 flex-col gap-6 p-6">
      <SectionHeader
        title="Policies"
        description="The rules the policy engine checks on every workspace request. POL-001 to POL-004 switch the engine's rules on or off for new requests; the others are shown for reference."
      />
      {switchError && <p className="text-sm text-destructive">{switchError}</p>}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Stat label="Blocking rules active" value={blockingCount} hint="Stop provisioning when they fail" />
        <Stat label="Warning rules active" value={warningCount} hint="Surface, but do not block" />
        <Stat label="Rules defined" value={policies.length} />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Rules</CardTitle>
          <CardDescription>
            In evaluation order. Blocking rules stop provisioning; warnings are recorded but do not block.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-0 divide-y divide-border p-0">
          {policies.map((p) => (
            <div key={p.id} className="flex flex-col px-4 py-3">
              <div className="flex items-start justify-between gap-3">
                <button
                  onClick={() => setExpanded((e) => (e === p.id ? null : p.id))}
                  aria-expanded={expanded === p.id}
                  className="flex flex-1 items-start gap-3 text-left"
                >
                  <ChevronDown
                    className={cn(
                      'mt-0.5 size-4 shrink-0 text-muted-foreground transition-transform',
                      expanded === p.id && 'rotate-180',
                    )}
                    aria-hidden
                  />
                  <div className="flex flex-col gap-0.5">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs text-muted-foreground">{p.code}</span>
                      <span className="text-sm font-medium text-foreground">{p.title}</span>
                    </div>
                    <span className="text-xs text-muted-foreground">{p.appliesTo}</span>
                    {expanded === p.id && (
                      <p className="mt-2 max-w-2xl text-sm text-muted-foreground">{p.description}</p>
                    )}
                  </div>
                </button>

                <div className="flex shrink-0 items-center gap-3">
                  <ToneBadge tone={p.severity === 'Blocking' ? 'danger' : 'warning'}>{p.severity}</ToneBadge>
                  <Switch
                    checked={p.enabled}
                    onCheckedChange={() => toggle(p.id)}
                    disabled={control(p).disabled}
                    aria-label={`${p.enabled ? 'Disable' : 'Enable'} ${p.title}`}
                    title={control(p).title}
                  />
                </div>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      <Alert>
        <ShieldCheck aria-hidden />
        <AlertDescription>
          POL-001 to POL-004 switch the governance service's rules for every new request; switching one
          off is recorded in the audit log. The other policies are shown for reference.
        </AlertDescription>
      </Alert>

      {/* Renewal periods, notices and deadline actions: changed by Workspaces Administrators (also in Settings). */}
      {isApiConfigured && <LifecyclePolicySection />}
    </div>
  )
}
