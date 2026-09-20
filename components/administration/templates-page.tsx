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
  FileStack,
  MoreHorizontal,
  Plus,
  ShieldCheck,
} from 'lucide-react'

import { cn } from '@/lib/utils'
import { Badge } from '@/components/ui/badge'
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

const sensitivityDot: Record<Sensitivity, string> = {
  Internal: 'bg-muted-foreground',
  Confidential: 'bg-warning',
  'Strictly Confidential': 'bg-destructive',
}

export function TemplatesPage() {
  const [templates] = useState(mockTemplates)

  return (
    <div className="flex flex-1 flex-col gap-6 p-6">
      <SectionHeader
        title="Governed Templates"
        description="The container templates workspace creation is built from. Preview only — nothing on this page is wired to the API."
        action={
          <Button size="sm" disabled>
            <Plus />
            New template
          </Button>
        }
      />

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {templates.map((t) => (
          <Card key={t.id} className="ring-1 ring-foreground/10">
            <CardHeader>
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-md border border-border bg-muted text-muted-foreground">
                    <FileStack className="size-4" />
                  </span>
                  <CardTitle>{t.name}</CardTitle>
                </div>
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
                  <span
                    key={s}
                    className="inline-flex items-center gap-1.5 rounded-full border border-border bg-muted/50 px-2 py-0.5 text-xs font-medium text-muted-foreground"
                  >
                    <span className={cn('size-1.5 rounded-full', sensitivityDot[s])} aria-hidden />
                    {s}
                  </span>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs text-muted-foreground">
                <div className="flex flex-col gap-0.5">
                  <span className="text-[0.65rem] font-semibold tracking-wide uppercase text-muted-foreground/70">
                    External sharing
                  </span>
                  <span className="text-foreground">{t.externalSharing}</span>
                </div>
                <div className="flex flex-col gap-0.5">
                  <span className="text-[0.65rem] font-semibold tracking-wide uppercase text-muted-foreground/70">
                    Retention
                  </span>
                  <span className="text-foreground">{t.retentionYears} years</span>
                </div>
                <div className="flex flex-col gap-0.5">
                  <span className="text-[0.65rem] font-semibold tracking-wide uppercase text-muted-foreground/70">
                    In use by
                  </span>
                  <span className="text-foreground">{t.inUseBy} workspace{t.inUseBy === 1 ? '' : 's'}</span>
                </div>
                <div className="flex flex-col gap-0.5">
                  <span className="text-[0.65rem] font-semibold tracking-wide uppercase text-muted-foreground/70">
                    Type
                  </span>
                  <span className="text-foreground">{t.workspaceType}</span>
                </div>
              </div>

              <div className="flex items-center justify-between border-t border-border pt-3">
                <Badge
                  variant={t.status === 'Published' ? 'default' : 'outline'}
                  className={cn(t.status === 'Draft' && 'text-muted-foreground')}
                >
                  {t.status === 'Published' && <ShieldCheck />}
                  {t.status}
                </Badge>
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
