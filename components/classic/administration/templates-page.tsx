'use client'
// Polaris Classic: the origin/master version of components/administration/templates-page.tsx, kept for the Classic theme.

/**
 * Templates: the site templates provisioning applies, and their state in SharePoint.
 *
 * Read from `GET /catalog/templates`. The repository
 * (`services/api/app/site_templates/`) is the source of truth; each template
 * is published to the tenant as a SharePoint site template, hidden from
 * everyone but `SITE_TEMPLATE_VIEWERS`, and applied by Polaris to every new
 * site of its workspace type. The workspace type's governance (sensitivities,
 * sharing, retention) comes from `GET /catalog/workspace-types`.
 *
 * The site templates aren't edited here. They change through the repository and
 * are published with `scripts/publish_site_templates.py`, so every change is
 * reviewed and versioned. The one setting edited here is each workspace type's
 * allowed classifications (Service Administrators, with a reason; product owner,
 * 21 Dec 2026), in the template's details.
 */

import { useMemo, useState } from 'react'
import { List, RefreshCw, TriangleAlert } from 'lucide-react'

import { ConceptIcon } from '@/lib/icons'
import { getSiteTemplates, getWorkspaceTypes } from '@/lib/api/client'
import type { SiteTemplate, TemplateList, WorkspaceTypeSpec } from '@/lib/api/types'
import { useApi } from '@/hooks/use-api'
import { TemplateClassificationsEditor } from '@/components/shared/administration/template-classifications'
import { SectionHeader } from '@/components/shared/section-header'
import { DataSourceBanner } from '@/components/shared/data-source'
import { SensitivityBadge } from '@/components/classic/shared/status-badge'
import { ToneBadge, type Tone } from '@/components/classic/shared/status'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'

const PUBLISH_COMMAND =
  'cd services/api && .venv/bin/python -m scripts.publish_site_templates --tenant https://<tenant>.sharepoint.com'

const COLUMN_TYPES: Record<string, string> = {
  DateTime: 'Date',
  User: 'Person',
  Boolean: 'Yes/No',
  Note: 'Multiple lines of text',
  Text: 'Single line of text',
  Choice: 'Choice',
  Number: 'Number',
}

function statusView(t: SiteTemplate): { tone: Tone; label: string; hint: string } {
  switch (t.status) {
    case 'published':
      return { tone: 'success', label: `Published v${t.version}`, hint: 'Applied to new sites.' }
    case 'outdated':
      return {
        tone: 'warning',
        label: `Outdated · SharePoint has v${t.publishedVersion}`,
        hint: 'New sites record a control gap until v' + t.version + ' is published.',
      }
    case 'missing':
      return {
        tone: 'danger',
        label: 'Not published',
        hint: 'New sites record a control gap until it is published.',
      }
    default:
      return {
        tone: 'neutral',
        label: 'Status unknown',
        hint: 'This API can’t reach SharePoint REST to check.',
      }
  }
}

function contentsSummary(t: SiteTemplate) {
  const libraries = t.lists.filter((l) => l.kind === 'library').length
  const lists = t.lists.filter((l) => l.kind === 'list').length
  const folders = t.lists.reduce((n, l) => n + l.folders.length, 0)
  const parts = [
    libraries && `${libraries} ${libraries === 1 ? 'library' : 'libraries'}`,
    lists && `${lists} ${lists === 1 ? 'list' : 'lists'}`,
    folders && `${folders} folders`,
  ].filter(Boolean)
  return parts.join(', ') || 'Settings only'
}

function Fact({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="text-foreground">{value}</dd>
    </div>
  )
}

export function TemplatesPage() {
  const templates = useApi(getSiteTemplates)
  const types = useApi(getWorkspaceTypes)
  const [open, setOpen] = useState<SiteTemplate | null>(null)

  const specFor = useMemo(() => {
    const byType = new Map((types.data ?? []).map((s) => [s.type, s]))
    return (t: SiteTemplate) => byType.get(t.workspaceTypes[0])
  }, [types.data])

  const list = templates.data ?? []
  const needsPublishing = list.filter((t) => t.status === 'missing' || t.status === 'outdated')
  const unknown = list.some((t) => t.status === 'unknown')

  return (
    <div className="flex flex-1 flex-col gap-6 p-6">
      <SectionHeader
        title="Templates"
        description="The site templates RENORYS applies to every new site of their workspace type. In SharePoint they’re hidden from everyone but administrators, so only RENORYS applies them."
        action={
          <Button variant="outline" onClick={templates.refresh} disabled={templates.loading}>
            <RefreshCw data-icon="inline-start" />
            Refresh
          </Button>
        }
      />
      <DataSourceBanner error={templates.error} />

      {needsPublishing.length > 0 && (
        <Alert>
          <TriangleAlert aria-hidden />
          <AlertTitle>
            {needsPublishing.length === 1
              ? `${needsPublishing[0].name} needs publishing`
              : `${needsPublishing.length} templates need publishing`}
          </AlertTitle>
          <AlertDescription>
            <p>The repository has a version SharePoint doesn’t. Publish from the repository:</p>
            <code className="mt-1 block rounded-md bg-muted px-2 py-1 font-mono text-xs break-all">
              {PUBLISH_COMMAND}
            </code>
          </AlertDescription>
        </Alert>
      )}
      {unknown && (
        <Alert>
          <TriangleAlert aria-hidden />
          <AlertDescription>
            This API can’t reach SharePoint REST (no certificate configured), so it can’t tell whether the
            templates are published.
          </AlertDescription>
        </Alert>
      )}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {templates.loading &&
          [0, 1, 2].map((i) => <Skeleton key={`skeleton-${i}`} className="h-72 w-full rounded-xl" />)}
        {list.map((t) => {
          const spec = specFor(t)
          const status = statusView(t)
          return (
            <Card key={t.id} className="ring-1 ring-foreground/10" data-testid="template-card">
              <CardHeader>
                <div className="flex items-start justify-between gap-2">
                  <CardTitle>{t.name}</CardTitle>
                  <span className="shrink-0 text-xs text-muted-foreground">v{t.version}</span>
                </div>
                <CardDescription>{t.description}</CardDescription>
              </CardHeader>
              <CardContent className="flex flex-1 flex-col gap-3">
                {spec && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {spec.allowedSensitivities.map((s) => (
                      <SensitivityBadge key={s} sensitivity={s} />
                    ))}
                  </div>
                )}
                <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
                  <Fact label="Workspace type" value={t.workspaceTypes.join(', ')} />
                  <Fact
                    label="In use by"
                    value={`${t.inUseBy} workspace${t.inUseBy === 1 ? '' : 's'}`}
                  />
                  {spec && <Fact label="External sharing" value={spec.allowedExternalSharing.join(', ')} />}
                  {spec && <Fact label="Retention" value={`${spec.retentionYears} years`} />}
                  <Fact label="Contents" value={contentsSummary(t)} />
                </dl>
                <div className="mt-auto flex items-center justify-between gap-2 border-t border-border pt-3">
                  <span title={status.hint}>
                    <ToneBadge tone={status.tone}>{status.label}</ToneBadge>
                  </span>
                  <Button variant="ghost" size="sm" onClick={() => setOpen(t)}>
                    View contents
                  </Button>
                </div>
              </CardContent>
            </Card>
          )
        })}
      </div>

      <TemplateSheet
        template={open}
        spec={open ? specFor(open) : undefined}
        onClose={() => setOpen(null)}
        onChanged={types.refresh}
      />
    </div>
  )
}

function ListBlock({ list }: { list: TemplateList }) {
  const Icon = list.kind === 'library' ? ConceptIcon.library : List
  const FolderIcon = ConceptIcon.folder
  return (
    <li className="flex flex-col gap-2 px-3 py-3">
      <div className="flex items-center gap-2">
        <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        <span className="text-sm font-medium text-foreground">{list.title}</span>
        <span className="text-xs text-muted-foreground">{list.kind}</span>
      </div>
      {list.description && <p className="text-xs text-muted-foreground">{list.description}</p>}
      {list.columns.length > 0 && (
        <ul className="flex flex-col gap-1 text-sm">
          {list.columns.map((c) => (
            <li key={c.name} className="flex items-center justify-between gap-3">
              <span className="text-foreground">{c.name}</span>
              <span className="text-xs text-muted-foreground">{COLUMN_TYPES[c.type] ?? c.type}</span>
            </li>
          ))}
        </ul>
      )}
      {list.folders.length > 0 && (
        <ul className="flex flex-wrap gap-1.5">
          {list.folders.map((f) => (
            <li
              key={f}
              className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-0.5 text-xs text-foreground"
            >
              <FolderIcon className="size-3.5 text-muted-foreground" aria-hidden />
              {f}
            </li>
          ))}
        </ul>
      )}
    </li>
  )
}

function TemplateSheet({
  template,
  spec,
  onClose,
  onChanged,
}: {
  template: SiteTemplate | null
  spec?: WorkspaceTypeSpec
  onClose: () => void
  onChanged?: () => void
}) {
  const status = template ? statusView(template) : null
  return (
    <Sheet open={template !== null} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="right" className="w-full gap-0 sm:max-w-lg" aria-label="Template contents">
        {template && status && (
          <>
            <SheetHeader className="border-b border-border pr-12">
              <SheetTitle>
                {template.name} v{template.version}
              </SheetTitle>
              <SheetDescription>{template.description}</SheetDescription>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <ToneBadge tone={status.tone}>{status.label}</ToneBadge>
                <span className="text-xs text-muted-foreground">{status.hint}</span>
              </div>
            </SheetHeader>

            <div className="flex flex-1 flex-col gap-5 overflow-y-auto px-4 py-4">
              <section className="flex flex-col gap-2">
                <h4 className="text-sm font-medium text-foreground">What every new site gets</h4>
                <ul className="divide-y divide-border rounded-lg border border-border">
                  {template.lists.map((l) => (
                    <ListBlock key={l.title} list={l} />
                  ))}
                </ul>
              </section>

              {template.settings.length > 0 && (
                <section className="flex flex-col gap-2">
                  <h4 className="text-sm font-medium text-foreground">Site settings</h4>
                  <ul className="flex flex-col gap-1 text-sm text-foreground">
                    {template.settings.map((s) => (
                      <li key={s}>{s}</li>
                    ))}
                  </ul>
                </section>
              )}

              {spec && (
                <section className="flex flex-col gap-2">
                  <h4 className="text-sm font-medium text-foreground">Governed by the {spec.type} policy</h4>
                  <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
                    <Fact label="Sensitivities" value={spec.allowedSensitivities.join(', ')} />
                    <Fact label="External sharing" value={spec.allowedExternalSharing.join(', ')} />
                    <Fact label="Retention" value={`${spec.retentionYears} years`} />
                    <Fact label="Certification" value={`Every ${spec.certificationIntervalDays} days`} />
                  </dl>
                </section>
              )}

              <TemplateClassificationsEditor workspaceType={template.workspaceTypes[0]} onChanged={onChanged} />

              <section className="flex flex-col gap-2">
                <h4 className="text-sm font-medium text-foreground">Source</h4>
                <dl className="grid grid-cols-1 gap-y-2 text-sm">
                  <Fact label="Repository" value={<code className="text-xs">services/api/app/site_templates/{template.id}/</code>} />
                  <Fact
                    label="SharePoint site template"
                    value={<code className="text-xs break-all">{template.siteTemplateId ?? 'Not published'}</code>}
                  />
                  <Fact label="Actions" value={`${template.actionCount} of SharePoint’s 300`} />
                </dl>
                <p className="text-xs text-muted-foreground">
                  To change it, edit the repository files, bump the version and publish. Changes are reviewed with
                  the code, and new sites always get the version in the repository.
                </p>
              </section>
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  )
}
