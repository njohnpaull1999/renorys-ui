'use client'

/**
 * Policies (Service Administration): the one policy catalogue the governance service applies
 * (`PolicyCatalogue`), and the lifecycle policies. Service Administrators only (the API agrees).
 */

import { FileCheck2 } from 'lucide-react'

import { isApiConfigured } from '@/lib/api/client'
import { ListPageHeader } from '@/components/shared/list-page'
import { PolicyCatalogue } from '@/components/shared/governance/policy-catalogue'
import { LifecyclePolicySection } from '@/components/shared/lifecycle/lifecycle-policy-section'
import { useShellNavigation } from '@/components/app-shell/app-shell'
import { requestSettingsSection } from '@/lib/settings-section'

export function PoliciesPage() {
  const navigate = useShellNavigation()
  return (
    <div className="flex w-full min-w-0 flex-1 flex-col gap-4 p-4 md:px-6 md:py-5" data-testid="policies-page">
      <ListPageHeader
        icon={FileCheck2}
        title="Policies"
        description="Every governance rule, as it is applied to workspace requests and to live workspaces: whether it is on, its severity, where it applies and how it is put right."
      />
      <PolicyCatalogue />
      {isApiConfigured && (
        // Read-only here: Settings is the one place the lifecycle policy is changed.
        <LifecyclePolicySection
          onOpenSettings={(part) => {
            requestSettingsSection(part === 'workspace' ? 'workspace-renewal' : 'guest-lifecycle')
            navigate('settings')
          }}
        />
      )}
    </div>
  )
}
