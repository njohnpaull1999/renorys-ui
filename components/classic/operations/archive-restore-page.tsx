'use client'
// Polaris Classic: the origin/master version of components/operations/archive-restore-page.tsx, kept for the Classic theme.

import { useState } from 'react'
import { ChevronRight, Info, TriangleAlert } from 'lucide-react'

import { ConceptIcon as I } from '@/lib/icons'
import { useSectionData } from '@/hooks/use-section-data'
import { isApiConfigured, listDeletedWorkspaces, listWorkspaces } from '@/lib/api/client'
import type { ApiWorkspace, MigrationJob } from '@/lib/api/types'
import { useArchiveDemonstration } from '@/components/shared/archive-demonstration'
import { BlobArchiveForm, BlobArchivedFilesList } from '@/components/shared/blob-archive'
import { ArchivedWorkspacesList, SiteArchivePicker } from '@/components/shared/archive-site'
import { DELETED_EXPLAINER, DeletedWorkspacesList } from '@/components/shared/deleted-workspaces'
import { ArchivedFilesList, FileArchiveForm } from '@/components/shared/file-archive'
import { restoredPart, useKeptPart } from '@/lib/auth/kept-place'
import { RestoreJobsList } from '@/components/shared/restore-jobs'
import { PageHeader } from '@/components/shared/page-header'
import { SharePointLogo } from '@/components/classic/shared/sharepoint-logo'
import { ToneBadge } from '@/components/classic/shared/status'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import {
  DirectionLayout,
  DirectionSection,
  Field,
  identity,
  selectClass,
} from '@/components/classic/operations/migration-shared'
import { CreateMigrationForm, FormTitle } from '@/components/classic/operations/new-migration-page'

/**
 * Archive & Restore, with the two archive approaches side by side
 * (docs/design/archive-architecture.md, scope decision S1):
 *
 * - **Microsoft 365 Archive**: files or whole sites move to Microsoft 365's
 *   own archive tier; the content stays in the tenant. Both forms are
 *   live where the deployment enables Microsoft 365 Archive (/health
 *   m365ArchiveConfigured); elsewhere they show settings only and send nothing.
 *   File-level archive doesn't reduce site storage, so nothing here may say
 *   it does.
 * - **PolarisX Blob Archive**: SharePoint files copied to Azure archive
 *   storage. Archive and rehydrate are live where storage is configured.
 * - **Restore from Azure File Share** is live and unchanged: a file-share
 *   migration with the destination fixed to a governed workspace
 *   (`createFileShareMigration`), shown in Migration history. It is not part
 *   of either archive approach, so it sits apart, under "Available today".
 *
 * Once a backend exists, flip the matching flag and wire that form's submit.
 */

type View = 'overview' | 'm365-files' | 'm365-site' | 'blob-archive' | 'blob-restore' | 'restore' | 'archived' | 'restore-jobs' | 'deleted'

/** Flip when each capability's engine and API exist. Microsoft 365 Archive
 *  (sites and files) is live when the service says so
 *  (`/health.m365ArchiveConfigured`; docs/specs/m365-archive, m365-file-archive). */
const blobArchiveAvailable = true

export function ArchiveRestorePage({ onStarted }: { onStarted: (job: MigrationJob) => void }) {
  // The section and the Archived items workspace are kept across a full-page sign-in.
  const [kept] = useState(() => restoredPart<{ view?: View; archivedWorkspaceId?: string }>('archive-restore'))
  const [view, setView] = useState<View>(kept?.view ?? 'overview')
  const [banner, setBanner] = useState<string | null>(null)
  // Kept here, not in the list, so it stays when the person moves between sections.
  const [archivedWorkspaceId, setArchivedWorkspaceId] = useState(kept?.archivedWorkspaceId ?? '')
  useKeptPart('archive-restore', () => ({ view, archivedWorkspaceId }))
  const showArchivedFiles = (workspaceId: string) => {
    setArchivedWorkspaceId(workspaceId)
    setBanner(null)
    setView('archived')
  }
  const {
    items: realWorkspaces,
    loading: workspacesLoading,
    refresh: refreshRealWorkspaces,
  } = useSectionData(listWorkspaces, identity, undefined)
  // Live or Demonstration Mode; in Demonstration Mode the Microsoft 365 parts see simulated archive state.
  const demonstration = useArchiveDemonstration(realWorkspaces)
  const { archiveOn, workspaces } = demonstration
  const refreshWorkspaces = () => {
    refreshRealWorkspaces()
    demonstration.refresh()
  }
  // Deleted workspaces aren't in `listWorkspaces`; the Deleted view asks for them.
  const { items: deletedWorkspaces, loading: deletedLoading } = useSectionData(
    listDeletedWorkspaces,
    identity,
    undefined,
  )

  const back = () => {
    setView('overview')
    setBanner(null)
  }

  return (
    <div className="flex flex-col gap-6 px-6 py-6">
      <PageHeader
        title="Archive & Restore"
        description="Archive inactive SharePoint content, and restore content when it's needed again."
      />

      {/* Only where a restore can be started: the archive previews send nothing anyway. */}
      {!isApiConfigured && (view === 'overview' || view === 'restore') && (
        <Alert>
          <TriangleAlert aria-hidden />
          <AlertDescription>No API is configured, so restores can&apos;t be started here.</AlertDescription>
        </Alert>
      )}


      {banner && (
        <Alert variant="destructive" role="alert">
          <TriangleAlert aria-hidden />
          <AlertDescription>{banner}</AlertDescription>
        </Alert>
      )}

      {view === 'overview' && <Overview onSelect={setView} m365Available={archiveOn} />}
      {view === 'm365-files' && (
        <M365FilesForm onBack={back} live={archiveOn} workspaces={workspaces} loading={workspacesLoading} onShowArchived={showArchivedFiles} />
      )}
      {view === 'm365-site' && (
        <M365SiteForm
          onBack={back}
          live={archiveOn}
          workspaces={workspaces}
          loading={workspacesLoading}
          onArchived={refreshWorkspaces}
        />
      )}
      {view === 'archived' && (
        <section aria-label="Archived items" className="flex flex-col gap-4">
          <FormTitle title="Archived items" onBack={back} backLabel="Archive & Restore" />
          <h2 className="text-base font-semibold text-foreground">Sites</h2>
          <p className="text-sm text-muted-foreground">
            Workspaces whose sites are in Microsoft 365 Archive. Owners can reactivate them here.
          </p>
          <ArchivedWorkspacesList
            workspaces={workspaces}
            loading={workspacesLoading}
            onChanged={refreshWorkspaces}
            simulatedSizes={demonstration.sizes}
          />
          <h2 className="mt-4 text-base font-semibold text-foreground">Files</h2>
          <p className="text-sm text-muted-foreground">
            Files archived in a workspace, by RENORYS or in SharePoint. Owners and members can reactivate them.
          </p>
          <ArchivedFilesList
            workspaces={workspaces}
            loading={workspacesLoading}
            workspaceId={archivedWorkspaceId}
            onWorkspaceChange={setArchivedWorkspaceId}
          />
        </section>
      )}
      {view === 'deleted' && (
        <section aria-label="Deleted workspaces" className="flex flex-col gap-3">
          <FormTitle title="Deleted in Microsoft 365" onBack={back} backLabel="Archive & Restore" />
          <p className="text-sm text-muted-foreground">{DELETED_EXPLAINER}</p>
          <DeletedWorkspacesList workspaces={deletedWorkspaces} loading={deletedLoading} />
        </section>
      )}
      {view === 'restore-jobs' && (
        <section aria-label="Restore jobs" className="flex flex-col gap-3">
          <FormTitle title="Restore jobs" onBack={back} backLabel="Archive & Restore" />
          <p className="text-sm text-muted-foreground">
            Sites brought back from Microsoft 365 Archive, by owners in RENORYS or in SharePoint. The people who
            started a restore and the workspace&apos;s owners are notified when it&apos;s back.
          </p>
          <RestoreJobsList onShowArchived={() => setView('archived')} />
        </section>
      )}
      {view === 'blob-archive' && <BlobArchiveForm onBack={back} onShowArchived={() => setView('blob-restore')} />}
      {view === 'blob-restore' && (
        <section aria-label="Blob archived files" className="flex flex-col gap-3">
          <FormTitle title="RENORYS Blob Archive: restore files" onBack={back} backLabel="Archive & Restore" />
          <p className="text-sm text-muted-foreground">
            Files archived to Azure Blob storage. Rehydrate one to put it back in its SharePoint folder; its stub is
            removed and the archived copy is kept.
          </p>
          <BlobArchivedFilesList />
        </section>
      )}
      {view === 'restore' && (
        <CreateMigrationForm
          kind="azureFiles"
          fixedDestination="sharepoint"
          title="Restore from Azure File Share"
          backLabel="Archive & Restore"
          submitLabel="Start restore"
          sourceKindLabel="Azure file share"
          workspaces={realWorkspaces}
          workspacesLoading={workspacesLoading}
          onBack={back}
          onCreated={onStarted}
          onError={setBanner}
        />
      )}
    </div>
  )
}

function Overview({ onSelect, m365Available }: { onSelect: (view: View) => void; m365Available: boolean }) {
  return (
    <>
      <section aria-labelledby="archive-approaches" className="flex flex-col gap-3">
        <h2 id="archive-approaches" className="text-sm font-medium text-foreground">
          Archive approaches
        </h2>
        <div className="grid gap-4 lg:grid-cols-2">
          <ApproachCard
            testId="m365-archive-card"
            title="Microsoft 365 Archive"
            description="Archive inactive SharePoint content within Microsoft 365."
            location="Content stays in Microsoft 365"
            available={m365Available}
          >
            <ActionRow
              testId="m365-archive-files"
              title="Archive files"
              description="Move selected files to Microsoft 365's archive tier. They stay searchable and can be reactivated."
              onClick={() => onSelect('m365-files')}
              label={m365Available ? 'Open' : 'View details'}
            />
            <ActionRow
              testId="m365-archive-site"
              title="Archive site"
              description="Archive a whole SharePoint site. It stays in your tenant and can be reactivated when required."
              onClick={() => onSelect('m365-site')}
              label={m365Available ? 'Open' : 'View details'}
            />
            {m365Available && (
              <ActionRow
                testId="m365-archived-items"
                title="Archived items"
                description="Archived sites and files, with Reactivate."
                onClick={() => onSelect('archived')}
                label="Open"
              />
            )}
            {m365Available && (
              <ActionRow
                testId="m365-restore-jobs"
                title="Restore jobs"
                description="Sites being brought back from the archive, and when they came back."
                onClick={() => onSelect('restore-jobs')}
                label="Open"
              />
            )}
            <ActionRow
              testId="m365-deleted-workspaces"
              title="Deleted workspaces"
              description="Workspaces whose Microsoft 365 group or site was deleted, and until when they can be restored."
              onClick={() => onSelect('deleted')}
              label="Open"
            />
          </ApproachCard>

          <ApproachCard
            testId="blob-archive-card"
            title="RENORYS Blob Archive"
            description="Move selected SharePoint content to Azure archive storage for long-term storage and future storage optimisation."
            location="Content is archived to Azure storage"
            available={blobArchiveAvailable}
          >
            <ActionRow
              testId="blob-archive-files"
              title="Archive files"
              description="Copy files to Azure Blob storage and leave a stub in their place to bring them back."
              onClick={() => onSelect('blob-archive')}
              label="Open"
            />
            <ActionRow
              testId="blob-restore-files"
              title="Restore files"
              description="Bring files archived to Azure storage back into their SharePoint folders."
              onClick={() => onSelect('blob-restore')}
              label="Open"
            />
          </ApproachCard>
        </div>
      </section>

      <section aria-labelledby="available-today" className="flex flex-col gap-3">
        <h2 id="available-today" className="text-sm font-medium text-foreground">
          Available today
        </h2>
        <div
          data-testid="azure-files-restore"
          className="flex flex-col gap-3 rounded-lg border border-border bg-card px-4 py-3 sm:flex-row sm:items-center sm:gap-4"
        >
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="text-sm font-medium text-foreground">Restore from Azure File Share</span>
            <span className="text-xs text-muted-foreground">
              Restore files, with their permissions, from an Azure file share into a governed
              workspace&apos;s SharePoint site. Progress is shown in Migration history.
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <ToneBadge tone="success">Available</ToneBadge>
            <Button type="button" variant="outline" size="sm" onClick={() => onSelect('restore')}>
              Restore
              <ChevronRight className="ml-1 size-4" aria-hidden />
            </Button>
          </div>
        </div>
      </section>
    </>
  )
}

/**
 * One archive approach: what it is, where the content ends up, and what it
 * offers. Availability is stated once, for the whole approach.
 */
function ApproachCard({
  testId,
  title,
  description,
  location,
  available,
  children,
}: {
  testId: string
  title: string
  description: string
  /** Where the archived content lives: the one fact that tells the two apart. */
  location: string
  available: boolean
  children: React.ReactNode
}) {
  return (
    <Card data-testid={testId} className="gap-0 py-0">
      <CardHeader className="gap-1 py-4">
        <CardTitle className="flex items-center justify-between gap-3">
          {title}
          {!available && <ToneBadge tone="neutral">Not enabled</ToneBadge>}
        </CardTitle>
        {/* Two lines reserved side by side, so both "where content goes"
            bands line up whatever the description's length. */}
        <CardDescription className="lg:min-h-10">{description}</CardDescription>
      </CardHeader>
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 border-t border-border bg-muted/40 px-4 py-2.5 text-sm">
        <span className="text-muted-foreground">Where content goes</span>
        <span className="font-medium text-foreground" data-testid={`${testId}-location`}>
          {location}
        </span>
      </div>
      <ul className="divide-y divide-border border-t border-border">{children}</ul>
    </Card>
  )
}

/** One capability of an approach. Without `onClick` it has no preview yet and is disabled. */
function ActionRow({
  testId,
  label = 'View details',
  title,
  description,
  onClick,
}: {
  testId: string
  /** The button's word: "View details" when the feature isn't enabled, "Open" for something live. */
  label?: string
  title: string
  description: string
  onClick?: () => void
}) {
  return (
    <li
      data-testid={testId}
      className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:gap-4"
    >
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-sm font-medium text-foreground">{title}</span>
        <span className="text-xs text-muted-foreground">{description}</span>
      </div>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="self-start sm:self-auto"
        onClick={onClick}
        disabled={!onClick}
        title={onClick ? undefined : 'Not enabled for this organisation'}
      >
        {label}
        <ChevronRight className="ml-1 size-4" aria-hidden />
      </Button>
    </li>
  )
}

/** The preview notice shared by every archive form that can't run yet. */
function PreviewNotice({ children }: { children: React.ReactNode }) {
  return (
    <Alert data-testid="archive-engine-unavailable">
      <Info aria-hidden />
      <AlertDescription>{children}</AlertDescription>
    </Alert>
  )
}

function FormFooterNote({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex gap-2 rounded-b-lg border-t border-border bg-muted/40 px-4 py-3 text-xs text-muted-foreground">
      <Info className="mt-px size-3.5 shrink-0" aria-hidden />
      <p>{children}</p>
    </div>
  )
}

function FormActions({ onBack, label, available }: { onBack: () => void; label: string; available: boolean }) {
  return (
    <div className="flex items-center justify-end gap-2 border-t border-border pt-4">
      <Button type="button" variant="outline" onClick={onBack}>
        Cancel
      </Button>
      <Button type="submit" disabled={!available} title={available ? undefined : 'Not enabled for this organisation'}>
        {label}
      </Button>
    </div>
  )
}

type Selection = 'all' | 'inactive'

/** "Everything" or "not modified for N days": the same criteria for every archive form. */
function SelectionFields({
  selection,
  onSelection,
  inactiveDays,
  onInactiveDays,
}: {
  selection: Selection
  onSelection: (s: Selection) => void
  inactiveDays: string
  onInactiveDays: (d: string) => void
}) {
  return (
    <>
      <Field label="What to archive">
        <select
          name="selection"
          value={selection}
          onChange={(e) => onSelection(e.target.value as Selection)}
          className={selectClass}
        >
          <option value="inactive">Files not modified recently</option>
          <option value="all">Everything in the location</option>
        </select>
      </Field>
      {selection === 'inactive' && (
        <Field label="Not modified for (days)" hint="Measured from each file's last modified date.">
          <Input
            name="inactiveDays"
            type="number"
            min={1}
            value={inactiveDays}
            onChange={(e) => onInactiveDays(e.target.value)}
            className="tabular-nums"
          />
        </Field>
      )}
    </>
  )
}

/** SharePoint site, library and optional folder: the source of a file archive. */
function SharePointLocationFields({ folderHint }: { folderHint: string }) {
  const [siteUrl, setSiteUrl] = useState('')
  const [library, setLibrary] = useState('Documents')
  const [folder, setFolder] = useState('')
  return (
    <>
      <Field label="SharePoint site URL">
        <Input
          name="sourceSiteUrl"
          value={siteUrl}
          onChange={(e) => setSiteUrl(e.target.value)}
          placeholder="https://cloudaventa.sharepoint.com/sites/finance"
        />
      </Field>
      <Field label="Library">
        <Input name="sourceLibrary" value={library} onChange={(e) => setLibrary(e.target.value)} />
      </Field>
      <Field label="Folder (optional)" hint={folderHint}>
        <Input
          name="sourceFolder"
          value={folder}
          onChange={(e) => setFolder(e.target.value)}
          placeholder="Finance/2019"
        />
      </Field>
    </>
  )
}

/**
 * Microsoft 365 Archive, files: a preview. The files move to Microsoft 365's
 * archive tier inside the tenant. Nothing is sent and nothing connects to
 * Microsoft 365.
 */
function M365FilesForm({
  onBack,
  live,
  workspaces,
  loading,
  onShowArchived,
}: {
  onBack: () => void
  live: boolean
  workspaces: ApiWorkspace[]
  loading: boolean
  onShowArchived: (workspaceId: string) => void
}) {
  const [displayName, setDisplayName] = useState('')
  const [selection, setSelection] = useState<Selection>('inactive')
  const [inactiveDays, setInactiveDays] = useState('365')

  if (live) {
    return (
      <section aria-label="Microsoft 365 Archive: files" className="flex w-full flex-col gap-5">
        <FormTitle title="Microsoft 365 Archive: files" onBack={onBack} backLabel="Archive & Restore" />
        <div className="rounded-lg border border-border bg-card p-4">
          <FileArchiveForm workspaces={workspaces} loading={loading} onShowArchived={onShowArchived} />
        </div>
      </section>
    )
  }

  return (
    <form
      aria-label="Microsoft 365 Archive: files"
      onSubmit={(e) => e.preventDefault()}
      className="flex w-full flex-col gap-5"
    >
      <FormTitle title="Microsoft 365 Archive: files" onBack={onBack} backLabel="Archive & Restore" />

      <PreviewNotice>
        Microsoft 365 Archive isn&apos;t enabled for this organisation (it needs pay-as-you-go Archive in Microsoft 365 and RENORYS&apos;s archive setting). This page shows its settings: nothing is archived or
        sent, and RENORYS doesn&apos;t connect to Microsoft 365 from this page.
      </PreviewNotice>

      <div className="max-w-md">
        <Field label="Display name">
          <Input
            name="displayName"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder="e.g. Finance 2019–2021 inactive files"
          />
        </Field>
      </div>

      <DirectionLayout
        source={
          <DirectionSection side="source" icon={SharePointLogo} kind="SharePoint Online">
            <SharePointLocationFields folderHint="Leave empty to archive from the whole library." />
          </DirectionSection>
        }
        destination={
          <DirectionSection side="destination" icon={I.archive} kind="Microsoft 365 Archive">
            <p className="text-sm font-medium text-foreground">Content stays in Microsoft 365.</p>
            <p className="text-sm text-muted-foreground">
              Archived files move to Microsoft 365&apos;s archive tier, in the same site and your
              tenant. They stay searchable in Microsoft 365, keep their permissions and compliance
              settings, and can be reactivated when required.
            </p>
            <p className="text-xs text-muted-foreground">
              Archiving files doesn&apos;t reduce the site&apos;s storage usage or quota.
            </p>
          </DirectionSection>
        }
      />

      <div className="flex flex-col rounded-lg border border-border bg-card">
        <div className="flex flex-col gap-4 p-4">
          <h3 className="text-sm font-medium text-foreground">Options</h3>
          <div className="grid items-start gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
            <SelectionFields
              selection={selection}
              onSelection={setSelection}
              inactiveDays={inactiveDays}
              onInactiveDays={setInactiveDays}
            />
          </div>
        </div>
        <FormFooterNote>
          RENORYS will track each archived file, report on it and record who archived it. Until then,
          nothing in SharePoint is changed from this page.
        </FormFooterNote>
      </div>

      <FormActions onBack={onBack} label="Archive files" available={false} />
    </form>
  )
}

/**
 * Microsoft 365 Archive, site: a preview. The whole site is archived inside
 * the tenant. Nothing is sent and nothing connects to Microsoft 365.
 */
function M365SiteForm({
  onBack,
  live,
  workspaces,
  loading,
  onArchived,
}: {
  onBack: () => void
  live: boolean
  workspaces: ApiWorkspace[]
  loading: boolean
  onArchived: () => void
}) {
  const [displayName, setDisplayName] = useState('')
  const [siteUrl, setSiteUrl] = useState('')

  if (live) {
    return (
      <section aria-label="Microsoft 365 Archive: site" className="flex w-full flex-col gap-5">
        <FormTitle title="Microsoft 365 Archive: site" onBack={onBack} backLabel="Archive & Restore" />
        <DirectionLayout
          source={
            <DirectionSection side="source" icon={SharePointLogo} kind="SharePoint Online">
              <SiteArchivePicker
                workspaces={workspaces}
                loading={loading}
                onArchived={onArchived}
                selectClassName={selectClass}
              />
            </DirectionSection>
          }
          destination={
            <DirectionSection side="destination" icon={I.archive} kind="Microsoft 365 Archive">
              <p className="text-sm font-medium text-foreground">Content stays in Microsoft 365.</p>
              <p className="text-sm text-muted-foreground">
                Reactivation is immediate for 7 days and up to 24 hours after that; once reactivated, it can&apos;t be
                archived again for 4 months.
              </p>
              <p className="text-xs text-muted-foreground">
                While the site is archived, people can&apos;t open its content.
              </p>
            </DirectionSection>
          }
        />
      </section>
    )
  }

  return (
    <form
      aria-label="Microsoft 365 Archive: site"
      onSubmit={(e) => e.preventDefault()}
      className="flex w-full flex-col gap-5"
    >
      <FormTitle title="Microsoft 365 Archive: site" onBack={onBack} backLabel="Archive & Restore" />

      <PreviewNotice>
        Microsoft 365 Archive isn&apos;t enabled for this organisation (it needs pay-as-you-go Archive in Microsoft 365 and RENORYS&apos;s archive setting). This page shows its settings: no site is archived or
        sent, and RENORYS doesn&apos;t connect to Microsoft 365 from this page.
      </PreviewNotice>

      <div className="max-w-md">
        <Field label="Display name">
          <Input
            name="displayName"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder="e.g. Project Atlas site, closed 2024"
          />
        </Field>
      </div>

      <DirectionLayout
        source={
          <DirectionSection side="source" icon={SharePointLogo} kind="SharePoint Online">
            <Field label="SharePoint site URL" hint="The whole site is archived: its libraries, lists and pages.">
              <Input
                name="siteUrl"
                value={siteUrl}
                onChange={(e) => setSiteUrl(e.target.value)}
                placeholder="https://cloudaventa.sharepoint.com/sites/project-atlas"
              />
            </Field>
          </DirectionSection>
        }
        destination={
          <DirectionSection side="destination" icon={I.archive} kind="Microsoft 365 Archive">
            <p className="text-sm font-medium text-foreground">Content stays in Microsoft 365.</p>
            <p className="text-sm text-muted-foreground">
              The site remains within your Microsoft 365 tenant and can be reactivated when required.
            </p>
            <p className="text-xs text-muted-foreground">
              While the site is archived, people can&apos;t open its content.
            </p>
          </DirectionSection>
        }
      />

      <FormActions onBack={onBack} label="Archive site" available={false} />
    </form>
  )
}
