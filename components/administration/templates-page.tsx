'use client'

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
import type { LucideIcon } from 'lucide-react'
import {
  Archive,
  ArrowRight,
  FolderOpen,
  Info,
  Layers,
  LayoutGrid,
  List,
  RefreshCw,
  Share2,
  TriangleAlert,
  UserRound,
} from 'lucide-react'

import { cn } from '@/lib/utils'
import { ConceptIcon } from '@/lib/icons'
import { getSiteTemplates, getWorkspaceTypes } from '@/lib/api/client'
import type { SiteTemplate, TemplateList, WorkspaceTypeSpec } from '@/lib/api/types'
import { useApi } from '@/hooks/use-api'
import { TemplateClassificationsEditor } from '@/components/shared/administration/template-classifications'
import { ListPageHeader } from '@/components/shared/list-page'
import { WorkspaceTypeMark } from '@/components/shared/product-marks'
import { DataSourceBanner } from '@/components/shared/data-source'
import { SensitivityBadge } from '@/components/shared/status-badge'
import { StatusIndicator, ToneBadge, type Tone } from '@/components/shared/status'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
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

/** A card fact: a small icon, the label, and the value under it. */
function IconFact({ icon: Icon, label, value }: { icon: LucideIcon; label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-start gap-2.5">
      <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
      <div className="flex min-w-0 flex-col">
        <dt className="text-xs text-muted-foreground">{label}</dt>
        <dd className="text-[13px] font-medium text-foreground">{value}</dd>
      </div>
    </div>
  )
}

/** Each workspace type's short name and card tint. */
const typeView: Record<string, { short: string; tint: string }> = {
  'Microsoft Team': { short: 'Team', tint: 'from-governance-muted' },
  'SharePoint Site': { short: 'SharePoint', tint: 'from-teal-muted' },
  'External Collaboration': { short: 'External', tint: 'from-brand-muted' },
  'Five Arrows Deal Site': { short: 'Five Arrows', tint: 'from-brand-muted' },
  'GADD Deal Site': { short: 'GADD', tint: 'from-brand-muted' },
}

export function TemplatesPage() {
  const templates = useApi(getSiteTemplates)
  const types = useApi(getWorkspaceTypes)
  const [open, setOpen] = useState<SiteTemplate | null>(null)
  const [filter, setFilter] = useState<string>('all')

  const specFor = useMemo(() => {
    const byType = new Map((types.data ?? []).map((s) => [s.type, s]))
    return (t: SiteTemplate) => byType.get(t.workspaceTypes[0])
  }, [types.data])

  const list = templates.data ?? []
  const needsPublishing = list.filter((t) => t.status === 'missing' || t.status === 'outdated')
  const unknown = list.some((t) => t.status === 'unknown')

  // Filter chips: the workspace types the templates actually cover.
  const presentTypes = [...new Set(list.flatMap((t) => t.workspaceTypes))]
  const shown = filter === 'all' ? list : list.filter((t) => t.workspaceTypes.includes(filter as SiteTemplate['workspaceTypes'][number]))

  return (
    <div className="flex flex-1 flex-col gap-4 p-4 md:px-6 md:py-5">
      <ListPageHeader
        icon={Layers}
        title="Templates"
        description="Pre-configured templates that RENORYS applies to new sites in your workspaces."
        actions={
          <Button size="lg" className="px-4" onClick={templates.refresh} disabled={templates.loading}>
            <RefreshCw className={cn(templates.loading && 'animate-spin')} aria-hidden />
            Refresh
          </Button>
        }
      />
      <DataSourceBanner error={templates.error} />

      <div className="flex items-center gap-3 rounded-xl border border-primary/15 bg-brand-muted/50 px-4 py-2.5 text-[13px] text-foreground/80">
        <Info className="size-4 shrink-0 text-primary" aria-hidden />
        <p>
          RENORYS applies these templates automatically to new sites. In SharePoint they&apos;re hidden from
          everyone except administrators, so only RENORYS applies them.
        </p>
      </div>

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

      <div className="flex flex-wrap items-center gap-2" aria-label="Filter templates by workspace type">
        {[{ id: 'all', label: 'All templates', count: list.length }, ...presentTypes.map((type) => ({
          id: type as string,
          label: typeView[type]?.short ?? type,
          count: list.filter((t) => t.workspaceTypes.includes(type)).length,
        }))].map((chip) => {
          const active = filter === chip.id
          return (
            <button
              key={chip.id}
              type="button"
              aria-pressed={active}
              onClick={() => setFilter(chip.id)}
              className={cn(
                'inline-flex h-9 items-center gap-2 rounded-lg border px-3.5 text-[13px] font-semibold whitespace-nowrap transition-colors duration-150 focus-visible:ring-3 focus-visible:ring-ring/40 focus-visible:outline-none',
                active
                  ? 'border-primary bg-primary text-primary-foreground shadow-xs'
                  : 'border-border/80 bg-card text-foreground hover:bg-muted/50',
              )}
            >
              {chip.id === 'all' ? (
                <Layers className="size-4" aria-hidden />
              ) : (
                <WorkspaceTypeMark type={chip.id} className="size-4" aria-hidden />
              )}
              {chip.label}
              <span className={cn('font-medium', active ? 'text-primary-foreground/85' : 'text-muted-foreground')}>
                ({chip.count})
              </span>
            </button>
          )
        })}
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {templates.loading &&
          [0, 1, 2].map((i) => <Skeleton key={`skeleton-${i}`} className="h-72 w-full rounded-xl" />)}
        {shown.map((t) => {
          const spec = specFor(t)
          const status = statusView(t)
          const type = t.workspaceTypes[0]
          return (
            <article
              key={t.id}
              data-testid="template-card"
              className="flex flex-col overflow-hidden rounded-xl border border-border/70 bg-card shadow-xs"
            >
              <div className={cn('flex flex-col gap-3 bg-linear-to-b to-card px-5 pt-5 pb-3', typeView[type]?.tint ?? 'from-muted')}>
                <div className="flex items-start gap-4">
                  <span
                    className="flex size-14 shrink-0 items-center justify-center rounded-xl border border-border/70 bg-card shadow-xs" // design-ok: template type mark tile
                    aria-hidden
                  >
                    <WorkspaceTypeMark type={type} className="size-9" /> {/* design-ok: workspace type mark */}
                  </span>
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-base font-semibold text-foreground">{t.name}</h3>
                      <span className="shrink-0 rounded-md bg-card/80 px-1.5 py-0.5 text-xs font-semibold text-primary">
                        v{t.version}
                      </span>
                    </div>
                    <p className="text-[13px] text-muted-foreground">{t.description}</p>
                  </div>
                </div>
                {spec && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {spec.allowedSensitivities.map((s) => (
                      <SensitivityBadge key={s} sensitivity={s} />
                    ))}
                  </div>
                )}
              </div>
              <dl className="grid grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] gap-x-4 gap-y-3 px-5 pt-2 pb-4">
                <IconFact icon={LayoutGrid} label="Workspace type" value={t.workspaceTypes.join(', ')} />
                <IconFact
                  icon={UserRound}
                  label="In use by"
                  value={`${t.inUseBy} workspace${t.inUseBy === 1 ? '' : 's'}`}
                />
                {spec && (
                  <IconFact icon={Share2} label="External sharing" value={spec.allowedExternalSharing.join(', ')} />
                )}
                {spec && <IconFact icon={Archive} label="Retention" value={`${spec.retentionYears} years`} />}
                <IconFact icon={FolderOpen} label="Contents" value={contentsSummary(t)} />
              </dl>
              <div className="mt-auto flex items-center justify-between gap-2 border-t border-border/70 px-5 py-3">
                <span title={status.hint}>
                  <StatusIndicator tone={status.tone} pill>
                    {status.label}
                  </StatusIndicator>
                </span>
                <Button variant="ghost" size="sm" className="font-semibold text-primary" onClick={() => setOpen(t)}>
                  View contents
                  <ArrowRight data-icon="inline-end" aria-hidden />
                </Button>
              </div>
            </article>
          )
        })}
      </div>

      {unknown && (
        <p className="flex items-center gap-2 text-xs text-muted-foreground">
          <Info className="size-3.5 shrink-0" aria-hidden />
          Status unknown: this API can’t reach SharePoint REST (no certificate configured), so it can’t tell whether
          the templates are published.
        </p>
      )}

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
