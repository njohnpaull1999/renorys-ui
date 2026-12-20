'use client'
// Polaris Classic: the same policy catalogue as the Modern theme, with the Classic header.

/**
 * Policies (Service Administration): the one policy catalogue the governance service applies
 * (`PolicyCatalogue`), and the lifecycle policies.
 */

import { isApiConfigured } from '@/lib/api/client'
import { SectionHeader } from '@/components/shared/section-header'
import { PolicyCatalogue } from '@/components/shared/governance/policy-catalogue'
import { LifecyclePolicySection } from '@/components/shared/lifecycle/lifecycle-policy-section'

export function PoliciesPage() {
  return (
    <div className="flex flex-1 flex-col gap-6 p-6" data-testid="policies-page">
      <SectionHeader
        title="Policies"
        description="Every governance rule, as it is applied to workspace requests and to live workspaces: whether it is on, its severity, where it applies and how it is put right."
      />
      <PolicyCatalogue />
      {isApiConfigured && <LifecyclePolicySection />}
    </div>
  )
}
