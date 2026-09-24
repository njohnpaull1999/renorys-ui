'use client'

/**
 * Templates — administrative mock.
 *
 * Deliberately static: this page renders a fixed, in-file list of governed
 * container templates and never calls the API. It exists to preview the
 * administration surface before the template catalog is backed by anything
 * real — nothing here should be mistaken for the live template configuration
 * that `catalog.workspace_types` actually serves to the create-workspace flow.
 */

import { useState } from 'react'
import {
  MoreHorizontal,
  Plus,
} from 'lucide-react'



import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { SectionHeader } from '@/components/shared/section-header'
import { SensitivityBadge } from '@/components/shared/status-badge'
import { ToneBadge } from '@/components/shared/status'
import type { Sensitivity, WorkspaceType } from '@/lib/view-models'

interface MockTemplate {
  id: string
  name: string
  workspaceType: WorkspaceType
  description: string
  sensitivities: Sensitivity[]
  externalSharing: 'Disabled' | 'Approved Domains' | 'Any Guest'
  retentionYears: number
  inUseBy: number
  status: 'Published' | 'Draft'
}

const mockTemplates: MockTemplate[] = [
  {
    id: 'tpl-gadd-deal-v4',
    name: 'GADD Deal Site',
    workspaceType: 'GADD Deal Site',
    description: 'Standard deal room for Global Advisory engagements, with a mandated access group and deal-code naming.',
    sensitivities: ['Confidential', 'Strictly Confidential'],
    externalSharing: 'Approved Domains',
    retentionYears: 7,
    inUseBy: 2,
    status: 'Published',
  },
  {
    id: 'tpl-five-arrows-deal-v2',
    name: 'Five Arrows Deal Site',
    workspaceType: 'Five Arrows Deal Site',
    description: 'Deal room for Five Arrows transactions. Approved-domain sharing only; strictly confidential deals block guests entirely.',
    sensitivities: ['Confidential', 'Strictly Confidential'],
    externalSharing: 'Approved Domains',
    retentionYears: 10,
    inUseBy: 1,
    status: 'Published',
  },
  {
    id: 'tpl-collaboration-team-v3',
    name: 'Collaboration Team',
    workspaceType: 'Microsoft Team',
    description: 'General-purpose Microsoft Team for a division or function. No deal code required.',
    sensitivities: ['Internal', 'Confidential'],
    externalSharing: 'Disabled',
    retentionYears: 5,
    inUseBy: 1,
    status: 'Published',
  },
  {
    id: 'tpl-document-hub-v3',
    name: 'Document Hub',
    workspaceType: 'SharePoint Site',
    description: 'Plain SharePoint site for a team or function that does not need a Team shell.',
    sensitivities: ['Internal', 'Confidential'],
    externalSharing: 'Disabled',
    retentionYears: 5,
    inUseBy: 2,
    status: 'Published',
  },
  {
    id: 'tpl-external-collab-v2',
    name: 'External Collaboration',
    workspaceType: 'External Collaboration',
    description: 'Guest-enabled workspace for working with a named external counterparty. Requires a reviewer and a fixed guest domain list.',
    sensitivities: ['Confidential', 'Strictly Confidential'],
    externalSharing: 'Any Guest',
    retentionYears: 3,
    inUseBy: 1,
    status: 'Published',
  },
  {
    id: 'tpl-secure-room-v1',
    name: 'Secure Deal Room (draft)',
    workspaceType: 'GADD Deal Site',
    description: 'Tighter variant of the GADD deal site with mandatory conditional access and no download for guests. Not yet published.',
    sensitivities: ['Strictly Confidential'],
    externalSharing: 'Approved Domains',
    retentionYears: 10,
    inUseBy: 0,
    status: 'Draft',
  },
]

export function TemplatesPage() {
  const [templates] = useState(mockTemplates)

  return (
    <div className="flex flex-1 flex-col gap-6 p-6">
      <SectionHeader
        title="Templates"
        description="The container templates workspace creation is built from. Preview only — nothing on this page is wired to the API."
        action={
          <Button disabled>
            <Plus data-icon="inline-start" />
            New template
          </Button>
        }
      />

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {templates.map((t) => (
          <Card key={t.id} className="ring-1 ring-foreground/10">
            <CardHeader>
              <div className="flex items-start justify-between gap-2">
                <CardTitle>{t.name}</CardTitle>
                <DropdownMenu>
                  <DropdownMenuTrigger
                    render={
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Actions for ${t.name}`}
                        disabled
                      />
                    }
                  >
                    <MoreHorizontal className="size-4" />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-40">
                    <DropdownMenuItem disabled>Edit</DropdownMenuItem>
                    <DropdownMenuItem disabled>Duplicate</DropdownMenuItem>
                    <DropdownMenuItem disabled>Archive</DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
              <CardDescription>{t.description}</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {t.sensitivities.map((s) => (
                  <SensitivityBadge key={s} sensitivity={s} />
                ))}
              </div>

              <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
                <div className="flex flex-col gap-0.5">
                  <span className="text-muted-foreground">
                    External sharing
                  </span>
                  <span className="text-foreground">{t.externalSharing}</span>
                </div>
                <div className="flex flex-col gap-0.5">
                  <span className="text-muted-foreground">
                    Retention
                  </span>
                  <span className="text-foreground">{t.retentionYears} years</span>
                </div>
                <div className="flex flex-col gap-0.5">
                  <span className="text-muted-foreground">
                    In use by
                  </span>
                  <span className="text-foreground">{t.inUseBy} workspace{t.inUseBy === 1 ? '' : 's'}</span>
                </div>
                <div className="flex flex-col gap-0.5">
                  <span className="text-muted-foreground">
                    Type
                  </span>
                  <span className="text-foreground">{t.workspaceType}</span>
                </div>
              </dl>

              <div className="flex items-center justify-between border-t border-border pt-3">
                <ToneBadge tone={t.status === 'Published' ? 'success' : 'neutral'}>{t.status}</ToneBadge>
                <Button variant="ghost" size="sm" disabled>
                  View steps
                </Button>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  )
}
