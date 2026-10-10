'use client'

import { useState } from 'react'
import type { LucideIcon } from 'lucide-react'
import {
  Archive,
  ChevronRight,
  CircleCheck,
  Cloud,
  Database,
  File,
  FileText,
  Folder,
  Info,
  Library,
  Link2,
  Network,
  RotateCcw,
  Server,
  Settings,
  TriangleAlert,
} from 'lucide-react'

import { cn } from '@/lib/utils'
import { useSectionData } from '@/hooks/use-section-data'
import { isApiConfigured, listDeletedWorkspaces, listWorkspaces } from '@/lib/api/client'
import type { ApiWorkspace, MigrationJob } from '@/lib/api/types'
import { useArchiveConfigured } from '@/components/shared/workspace-archive'
import { ArchivedWorkspacesList, SiteArchivePicker } from '@/components/shared/archive-site'
import { DELETED_EXPLAINER, DeletedWorkspacesList } from '@/components/shared/deleted-workspaces'
import { ArchivedFilesList, FileArchiveForm } from '@/components/shared/file-archive'
import { RestoreJobsList } from '@/components/shared/restore-jobs'
import { SharePointLogo } from '@/components/shared/sharepoint-logo'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { identity } from '@/components/operations/migration-shared'
import {
  DirectionArrow,
  FormField,
  IconInput,
  SelectBox,
  SideCard,
} from '@/components/operations/migration-form-parts'
import { ArchiveBoxIllustration, BlobIllustration } from '@/components/operations/archive-illustrations'
import { CreateMigrationForm, FormTitle } from '@/components/operations/new-migration-page'

/**
 * Archive & Restore, with the two archive approaches side by side
 * (docs/design/archive-architecture.md, scope decision S1):
 *
 * - **Microsoft 365 Archive**: files or whole sites move to Microsoft 365's
 *   own archive tier; the content stays in the tenant. Both forms are
 *   previews: not connected to Microsoft 365, no API calls, nothing sent.
 *   File-level archive doesn't reduce site storage, so nothing here may say
 *   it does.
 * - **PolarisX Blob Archive**: SharePoint files copied to Azure archive
 *   storage. Archive is a preview; restoring from it doesn't exist yet.
 * - **Restore from Azure File Share** is live and unchanged: a file-share
 *   migration with the destination fixed to a governed workspace
 *   (`createFileShareMigration`), shown in Migration history. It is not part
 *   of either archive approach, so it sits apart, under "Available today".
 *
 * Once a backend exists, flip the matching flag and wire that form's submit.
 */

type View = 'overview' | 'm365-files' | 'm365-site' | 'blob-archive' | 'restore' | 'archived' | 'restore-jobs' | 'deleted'

/** Flip when each capability's engine and API exist. Microsoft 365 Archive
 *  (sites and files) is live when the service says so
 *  (`/health.m365ArchiveConfigured`; docs/specs/m365-archive, m365-file-archive). */
const blobArchiveAvailable = false

/** Tinted icon tiles, by meaning (docs/design-system.md → Icons, rule 2). */
const tile = {
  blue: 'bg-brand-muted text-primary',
  purple: 'bg-governance-muted text-governance',
  teal: 'bg-teal-muted text-teal',
  green: 'bg-success-muted text-success',
} as const

function IconTile({
  icon: Icon,
  tint,
  size = 'md',
  round = false,
}: {
  icon: LucideIcon
  tint: keyof typeof tile
  size?: 'sm' | 'md' | 'lg'
  round?: boolean
}) {
  return (
    <span
      aria-hidden
      className={cn(
        'flex shrink-0 items-center justify-center', // design-ok: semantic icon tile, as the reference design
        size === 'sm' && 'size-10 rounded-lg',
        size === 'md' && 'size-14 rounded-xl',
        size === 'lg' && 'size-16 rounded-2xl',
        round && 'rounded-full',
        tile[tint],
      )}
    >
      <Icon className={size === 'sm' ? 'size-5' : 'size-7'} /> {/* design-ok: feature icon */}
    </span>
  )
}

/** A soft pill: "Coming soon", "Available", a location. */
function Pill({
  tone,
  dot = false,
  children,
  testId,
}: {
  tone: 'info' | 'success'
  dot?: boolean
  children: React.ReactNode
  testId?: string
}) {
  return (
    <span
      data-testid={testId}
      className={cn(
        'inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium whitespace-nowrap',
        tone === 'info' ? 'bg-brand-muted text-primary' : 'bg-success-muted text-success',
      )}
    >
      {dot && (
        <span
          className={cn('size-2 rounded-full', tone === 'info' ? 'bg-primary' : 'bg-success')}
          aria-hidden
        />
      )}
      {children}
    </span>
  )
}

const tabs = [
  { id: 'overview', label: 'Overview', available: true },
  { id: 'archived', label: 'Archived items', available: true },
  { id: 'restore-jobs', label: 'Restore jobs', available: false },
  { id: 'deleted', label: 'Deleted', available: true },
  { id: 'settings', label: 'Settings', available: false },
] as const

export function ArchiveRestorePage({ onStarted }: { onStarted: (job: MigrationJob) => void }) {
  const [view, setView] = useState<View>('overview')
  const [banner, setBanner] = useState<string | null>(null)
  const archiveOn = useArchiveConfigured()
  const {
    items: workspaces,
    loading: workspacesLoading,
    refresh: refreshWorkspaces,
  } = useSectionData(listWorkspaces, identity, undefined)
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
    <div className="flex flex-1 flex-col">
      <div className="border-b border-border/70 bg-linear-to-r from-card via-brand-muted/40 to-card">
        <div className="flex items-center gap-5 px-6 pt-6 pb-5">
          <IconTile icon={Archive} tint="blue" size="lg" />
          <div className="flex min-w-0 flex-col gap-1">
            <h1 className="text-[26px] leading-8 font-semibold tracking-tight text-foreground">
              Archive &amp; Restore
            </h1>
            <p className="text-sm text-muted-foreground">
              Archive inactive SharePoint content, and restore content when it&apos;s needed again.
            </p>
          </div>
        </div>
        <nav aria-label="Archive & Restore sections" className="flex gap-1 px-6">
          {tabs.map((t) => {
            const active =
              t.id === 'archived' || t.id === 'restore-jobs' || t.id === 'deleted'
                ? view === t.id
                : t.id === 'overview' && !['restore', 'archived', 'restore-jobs', 'deleted'].includes(view)
            // Archived items and Restore jobs are Microsoft 365 Archive's, so they're there when that is.
            const available = t.id === 'archived' || t.id === 'restore-jobs' ? archiveOn : t.available
            return (
              <button
                key={t.id}
                type="button"
                disabled={!available}
                aria-current={active ? 'page' : undefined}
                title={available ? undefined : 'Coming soon: available once Archive & Restore is enabled'}
                onClick={() =>
                  t.id === 'overview'
                    ? back()
                    : (t.id === 'archived' || t.id === 'restore-jobs' || t.id === 'deleted') && setView(t.id)
                }
                className={cn(
                  'relative px-4 pt-2 pb-3 text-sm font-medium transition-colors duration-150',
                  active ? 'text-primary' : 'text-foreground/75',
                  available ? 'hover:text-foreground' : 'cursor-not-allowed opacity-60',
                )}
              >
                {t.label}
                {active && (
                  <span className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-primary" aria-hidden />
                )}
              </button>
            )
          })}
        </nav>
      </div>

      <div className="flex flex-col gap-6 px-6 py-6">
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
          <M365FilesForm onBack={back} live={archiveOn} workspaces={workspaces} loading={workspacesLoading} />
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
          <section aria-label="Archived items" className="flex flex-col gap-3">
            <FormTitle title="Archived items" onBack={back} backLabel="Archive & Restore" />
            <h2 className="text-base font-semibold text-foreground">Sites</h2>
            <p className="text-sm text-muted-foreground">
              Workspaces whose sites are in Microsoft 365 Archive. Owners can reactivate them here.
            </p>
            <ArchivedWorkspacesList workspaces={workspaces} loading={workspacesLoading} onChanged={refreshWorkspaces} />
            <h2 className="mt-4 text-base font-semibold text-foreground">Files</h2>
            <p className="text-sm text-muted-foreground">
              Files archived in a workspace, by RenOrisX or in SharePoint. Owners and members can reactivate them.
            </p>
            <ArchivedFilesList workspaces={workspaces} loading={workspacesLoading} />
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
              Sites brought back from Microsoft 365 Archive, by owners in RenOrisX or in SharePoint. The people who
              started a restore and the workspace&apos;s owners are notified when it&apos;s back.
            </p>
            <RestoreJobsList onShowArchived={() => setView('archived')} />
          </section>
        )}
        {view === 'blob-archive' && <ArchiveForm onBack={back} />}
        {view === 'restore' && (
          <CreateMigrationForm
            kind="azureFiles"
            fixedDestination="sharepoint"
            title="Restore from Azure File Share"
            backLabel="Archive & Restore"
            submitLabel="Start restore"
            sourceKindLabel="Azure file share"
            workspaces={workspaces}
            workspacesLoading={workspacesLoading}
            onBack={back}
            onCreated={onStarted}
            onError={setBanner}
          />
        )}
      </div>
    </div>
  )
}

function Overview({ onSelect, m365Available }: { onSelect: (view: View) => void; m365Available: boolean }) {
  return (
    <>
      <section aria-labelledby="archive-approaches" className="flex flex-col gap-3">
        <h2 id="archive-approaches" className="text-xl font-semibold text-foreground">
          Archive approaches
        </h2>
        <div className="grid gap-5 lg:grid-cols-2">
          <ApproachCard
            testId="m365-archive-card"
            icon={Archive}
            tint="purple"
            title="Microsoft 365 Archive"
            description="Archive inactive SharePoint content within Microsoft 365."
            location="Content stays in Microsoft 365"
            available={m365Available}
          >
            <ActionRow
              testId="m365-archive-files"
              icon={File}
              title="Archive files"
              description="Move selected files to Microsoft 365's archive tier. They stay searchable and can be reactivated."
              onClick={() => onSelect('m365-files')}
              label={m365Available ? 'Open' : 'Preview'}
            />
            <ActionRow
              testId="m365-archive-site"
              icon={Network}
              title="Archive site"
              description="Archive a whole SharePoint site. It stays in your tenant and can be reactivated when required."
              onClick={() => onSelect('m365-site')}
              label={m365Available ? 'Open' : 'Preview'}
            />
          </ApproachCard>

          <ApproachCard
            testId="blob-archive-card"
            icon={Cloud}
            tint="teal"
            title="RenOrisX Blob Archive"
            description="Move selected SharePoint content to Azure archive storage for long-term storage and future storage optimisation."
            location="Content is archived to Azure storage"
            available={blobArchiveAvailable}
          >
            <ActionRow
              testId="blob-archive-files"
              icon={File}
              title="Archive files"
              description="Copy selected files to Azure archive storage, with the details needed to find and restore them."
              onClick={() => onSelect('blob-archive')}
            />
            <ActionRow
              testId="blob-restore-files"
              icon={RotateCcw}
              title="Restore files"
              description="Bring files archived to Azure storage back into SharePoint, with their permissions."
            />
          </ApproachCard>
        </div>
      </section>

      <section aria-labelledby="available-today" className="flex flex-col gap-3">
        <h2 id="available-today" className="text-xl font-semibold text-foreground">
          Available today
        </h2>
        <div
          data-testid="azure-files-restore"
          className="flex flex-col gap-4 rounded-xl border border-border/70 bg-card px-5 py-4 shadow-xs sm:flex-row sm:items-center sm:gap-5"
        >
          <IconTile icon={RotateCcw} tint="green" size="md" round />
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <span className="text-base font-semibold text-foreground">Restore from Azure File Share</span>
            <span className="text-[13px] text-muted-foreground">
              Restore files, with their permissions, from an Azure file share into a governed
              workspace&apos;s SharePoint site. Progress is shown in Migration history.
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-3">
            <Pill tone="success" dot>
              Available
            </Pill>
            <Button type="button" size="lg" className="px-4" onClick={() => onSelect('restore')}>
              Restore
              <ChevronRight data-icon="inline-end" />
            </Button>
          </div>
        </div>
      </section>

      <div className="flex items-start gap-3 rounded-xl border border-primary/20 bg-brand-muted/50 px-5 py-4">
        <Info className="mt-0.5 size-5 shrink-0 fill-primary text-primary-foreground" aria-hidden />
        <div className="flex flex-col gap-0.5">
          <p className="text-[15px] font-semibold text-primary">Note</p>
          <p className="text-[13px] text-muted-foreground">
            Archived storage usage and reporting will be available once Archive &amp; Restore is
            enabled.
          </p>
        </div>
      </div>
    </>
  )
}

/**
 * One archive approach: what it is, where the content ends up, and what it
 * offers. Availability is stated once, for the whole approach.
 */
function ApproachCard({
  testId,
  icon,
  tint,
  title,
  description,
  location,
  available,
  children,
}: {
  testId: string
  icon: LucideIcon
  tint: keyof typeof tile
  title: string
  description: string
  /** Where the archived content lives: the one fact that tells the two apart. */
  location: string
  available: boolean
  children: React.ReactNode
}) {
  return (
    <section
      data-testid={testId}
      aria-label={title}
      className="flex flex-col rounded-xl border border-border/70 bg-card px-5 shadow-xs"
    >
      <header className="flex items-start gap-4 pt-5 pb-4">
        <IconTile icon={icon} tint={tint} size="md" />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <h3 className="pt-1 text-lg font-semibold text-foreground">{title}</h3>
            {!available && (
              <Pill tone="info" dot>
                Coming soon
              </Pill>
            )}
          </div>
          {/* Two lines reserved side by side, so both "where content goes"
              rows line up whatever the description's length. */}
          <p className="text-[13px] text-muted-foreground lg:min-h-10">{description}</p>
        </div>
      </header>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-border/70 py-3 text-[13px]">
        <span className="text-muted-foreground">Where content goes</span>
        <Pill tone="success" testId={`${testId}-location`}>
          {location}
        </Pill>
      </div>
      <ul className="flex flex-col divide-y divide-border/70 border-t border-border/70">{children}</ul>
    </section>
  )
}

/** One capability of an approach. Without `onClick` it has no preview yet and is disabled. */
function ActionRow({
  testId,
  label = 'Preview',
  icon,
  title,
  description,
  onClick,
}: {
  testId: string
  /** The button's word: "Preview" for a settings preview, "Open" for something live. */
  label?: string
  icon: LucideIcon
  title: string
  description: string
  onClick?: () => void
}) {
  return (
    <li data-testid={testId} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:gap-4">
      <IconTile icon={icon} tint="blue" size="sm" />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-[15px] font-semibold text-foreground">{title}</span>
        <span className="text-[13px] text-muted-foreground">{description}</span>
      </div>
      <Button
        type="button"
        variant="outline"
        className="self-start border-border/80 bg-card px-3 shadow-xs sm:self-auto"
        onClick={onClick}
        disabled={!onClick}
        title={onClick ? undefined : 'Coming soon'}
      >
        {label}
        <ChevronRight data-icon="inline-end" />
      </Button>
    </li>
  )
}

/** The preview notice shared by every archive form that can't run yet. */
function PreviewNotice({ children }: { children: React.ReactNode }) {
  return (
    <div
      role="note"
      data-testid="archive-engine-unavailable"
      className="flex items-start gap-3 rounded-xl border border-primary/15 bg-brand-muted/50 px-4 py-2.5 text-[13px] text-foreground/80"
    >
      <Info className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
      <p>{children}</p>
    </div>
  )
}

/** A blue information strip inside a card. */
function InfoStrip({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        'flex items-start gap-2.5 rounded-lg border border-primary/15 bg-brand-muted/50 px-3.5 py-2.5 text-[13px] text-foreground/80',
        className,
      )}
    >
      <Info className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
      <div className="min-w-0">{children}</div>
    </div>
  )
}

/** A green-ticked statement about where the content goes. */
function Assurance({ children }: { children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-2.5 text-[13px] text-foreground/85">
      <CircleCheck className="mt-px size-5 shrink-0 fill-success text-card" aria-hidden /> {/* design-ok: filled tick */}
      <span>{children}</span>
    </li>
  )
}

/** A card with a tinted icon tile, a title and a line under it, and a pill on the right. */
function StepCard({
  icon: Icon,
  title,
  description,
  pill,
  children,
  className,
}: {
  icon: LucideIcon
  title: string
  description: string
  pill?: string
  children: React.ReactNode
  className?: string
}) {
  return (
    <section aria-label={title} className={cn('flex flex-col gap-4 rounded-xl border border-border/70 bg-card p-5 shadow-xs', className)}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3.5">
          <span
            className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-brand-muted text-primary" // design-ok: section icon tile, as in the design
            aria-hidden
          >
            <Icon className="size-5" />
          </span>
          <div className="flex flex-col">
            <h3 className="text-lg font-semibold text-foreground">{title}</h3>
            <p className="text-[13px] text-muted-foreground">{description}</p>
          </div>
        </div>
        {pill && <SourcePill label={pill} />}
      </div>
      {children}
    </section>
  )
}

function SourcePill({ label }: { label: string }) {
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-border/70 bg-card px-3 py-1 text-xs font-semibold text-foreground shadow-xs">
      <span className="size-2 rounded-full bg-success" aria-hidden />
      {label}
    </span>
  )
}

function FormActions({ onBack, label, available }: { onBack: () => void; label: string; available: boolean }) {
  return (
    <div className="flex shrink-0 items-center justify-end gap-2">
      <Button type="button" variant="outline" size="lg" className="bg-card px-5" onClick={onBack}>
        Cancel
      </Button>
      <Button type="submit" size="lg" className="px-5" disabled={!available} title={available ? undefined : 'Coming soon'}>
        <Archive aria-hidden />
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
      <FormField
        label="What to archive"
        hint={
          selection === 'inactive'
            ? "Only files that haven't been modified within the specified period will be archived."
            : 'Every file in the location is archived.'
        }
      >
        <SelectBox
          icon={FileText}
          name="selection"
          value={selection}
          onChange={(e) => onSelection(e.target.value as Selection)}
        >
          <option value="inactive">Files not modified recently</option>
          <option value="all">Everything in the location</option>
        </SelectBox>
      </FormField>
      {selection === 'inactive' && (
        <FormField label="Not modified for (days)" required hint="Measured from each file's last modified date.">
          <IconInput
            name="inactiveDays"
            type="number"
            min={1}
            value={inactiveDays}
            onChange={(e) => onInactiveDays(e.target.value)}
            className="tabular-nums"
          />
        </FormField>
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
      <FormField label="SharePoint site URL" required>
        <IconInput
          icon={Link2}
          name="sourceSiteUrl"
          value={siteUrl}
          onChange={(e) => setSiteUrl(e.target.value)}
          placeholder="https://cloudaventa.sharepoint.com/sites/finance"
        />
      </FormField>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Library" required>
          <IconInput icon={Library} name="sourceLibrary" value={library} onChange={(e) => setLibrary(e.target.value)} />
        </FormField>
        <FormField label="Folder (optional)">
          <IconInput
            icon={Folder}
            name="sourceFolder"
            value={folder}
            onChange={(e) => setFolder(e.target.value)}
            placeholder="Finance/2019"
          />
        </FormField>
      </div>
      <InfoStrip>{folderHint}</InfoStrip>
    </>
  )
}

/** The Microsoft 365 Archive explainer: an illustration, what happens, and what to know. */
function M365ArchiveExplainer({
  title,
  points,
  notes,
}: {
  title: string
  points: string[]
  notes: string[]
}) {
  return (
    <section aria-label={title} className="flex flex-col gap-4 rounded-xl border border-border/70 bg-card p-5 shadow-xs">
      <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-start">
        <ArchiveBoxIllustration className="w-40 shrink-0 sm:w-44" />
        <div className="flex flex-col gap-2">
          <h3 className="text-lg font-semibold text-foreground">{title}</h3>
          <p className="text-sm text-muted-foreground">Content stays in Microsoft 365.</p>
          <ul className="mt-1 flex flex-col gap-2.5">
            {points.map((p) => (
              <Assurance key={p}>{p}</Assurance>
            ))}
          </ul>
        </div>
      </div>
      <InfoStrip>
        {notes.length === 1 ? (
          notes[0]
        ) : (
          <>
            <p className="font-semibold text-foreground">Good to know</p>
            <ul className="mt-1 list-disc space-y-0.5 pl-4">
              {notes.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
          </>
        )}
      </InfoStrip>
    </section>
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
}: {
  onBack: () => void
  live: boolean
  workspaces: ApiWorkspace[]
  loading: boolean
}) {
  const [selection, setSelection] = useState<Selection>('inactive')
  const [inactiveDays, setInactiveDays] = useState('365')

  if (live) {
    return (
      <section aria-label="Microsoft 365 Archive: files" className="flex w-full flex-col gap-4">
        <FormTitle title="Microsoft 365 Archive: files" onBack={onBack} backLabel="Archive & Restore" />
        <section aria-label="Files to archive" className="flex flex-col gap-6 rounded-xl border border-border/70 bg-card p-5 shadow-xs">
          <NumberedStep
            n={1}
            title="Choose the files"
            description="Inactive files in a library or folder, or files and folders you pick. Only owners can archive."
            pill="SharePoint Online"
          >
            <FileArchiveForm workspaces={workspaces} loading={loading} />
          </NumberedStep>
        </section>
      </section>
    )
  }

  return (
    <form
      aria-label="Microsoft 365 Archive: files"
      onSubmit={(e) => e.preventDefault()}
      className="flex w-full flex-col gap-4"
    >
      <FormTitle title="Microsoft 365 Archive: files" onBack={onBack} backLabel="Archive & Restore" />

      <PreviewNotice>
        Microsoft 365 Archive is coming soon. This preview shows its settings: nothing is archived or sent, and
        RenOrisX doesn&apos;t connect to Microsoft 365 from this page.
      </PreviewNotice>

      <div className="grid items-stretch gap-4 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <StepCard
          icon={Archive}
          title="1. Select source"
          description="Choose the SharePoint site and the content to archive."
          pill="SharePoint Online"
        >
          <SharePointLocationFields folderHint="Leave the folder empty to archive the entire library." />
        </StepCard>
        <M365ArchiveExplainer
          title="2. Archive to Microsoft 365"
          points={[
            "Archived files move to Microsoft 365's archive tier in the same site and tenant.",
            'They remain searchable in Microsoft 365.',
            'Permissions and compliance settings are kept and can be reactivated when required.',
          ]}
          notes={["Archiving files doesn't reduce the site's storage usage or quota."]}
        />
      </div>

      <StepCard icon={Settings} title="3. Archiving options" description="Choose what to archive and for how long files must be inactive.">
        <div className="grid items-start gap-x-6 gap-y-4 md:grid-cols-2">
          <SelectionFields
            selection={selection}
            onSelection={setSelection}
            inactiveDays={inactiveDays}
            onInactiveDays={setInactiveDays}
          />
        </div>
        <div className="flex flex-col gap-3 rounded-lg border border-primary/15 bg-brand-muted/50 p-3 lg:flex-row lg:items-center">
          <p className="flex flex-1 items-start gap-2.5 text-[13px] text-foreground/80">
            <Info className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
            RenOrisX will track each archived file, report on it and record who archived it. Until then, nothing in
            SharePoint is changed from this page.
          </p>
          <FormActions onBack={onBack} label="Archive files" available={false} />
        </div>
      </StepCard>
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
      <section aria-label="Microsoft 365 Archive: site" className="flex w-full flex-col gap-4">
        <FormTitle title="Microsoft 365 Archive: site" onBack={onBack} backLabel="Archive & Restore" />
        <div className="grid items-stretch gap-4 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
          <section aria-label="Site to archive" className="flex flex-col gap-6 rounded-xl border border-border/70 bg-card p-5 shadow-xs">
            <NumberedStep
              n={1}
              title="Choose the workspace"
              description="Its whole SharePoint site is archived: libraries, lists and pages. Only owners can archive."
              pill="SharePoint Online"
            >
              <SiteArchivePicker workspaces={workspaces} loading={loading} onArchived={onArchived} />
            </NumberedStep>
          </section>
          <M365ArchiveExplainer
            title="Archive to Microsoft 365"
            points={[
              'The site stays in your Microsoft 365 tenant.',
              'Permissions and compliance settings are kept.',
              'Reactivation is immediate for 7 days, up to 24 hours after that.',
            ]}
            notes={[
              "While the site is archived, people can't open its content.",
              "Once reactivated, it can't be archived again for 4 months.",
            ]}
          />
        </div>
      </section>
    )
  }

  return (
    <form
      aria-label="Microsoft 365 Archive: site"
      onSubmit={(e) => e.preventDefault()}
      className="flex w-full flex-col gap-4"
    >
      <FormTitle title="Microsoft 365 Archive: site" onBack={onBack} backLabel="Archive & Restore" />

      <PreviewNotice>
        Microsoft 365 Archive is coming soon. This preview shows its settings: no site is archived or sent, and
        RenOrisX doesn&apos;t connect to Microsoft 365 from this page.
      </PreviewNotice>

      <div className="grid items-stretch gap-4 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <section aria-label="Site to archive" className="flex flex-col gap-6 rounded-xl border border-border/70 bg-card p-5 shadow-xs">
          <NumberedStep n={1} title="Provide a name (optional)" description="This will help you identify this archive job.">
            <IconInput
              name="displayName"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="e.g. Project Atlas site, closed 2024"
            />
          </NumberedStep>
          <NumberedStep
            n={2}
            title="Select source site"
            description="Choose the SharePoint site to archive."
            pill="SharePoint Online"
          >
            <FormField label="SharePoint site URL" required>
              <IconInput
                icon={Link2}
                name="siteUrl"
                value={siteUrl}
                onChange={(e) => setSiteUrl(e.target.value)}
                placeholder="https://cloudaventa.sharepoint.com/sites/project-atlas"
              />
            </FormField>
            <InfoStrip>The whole site is archived: its libraries, lists and pages.</InfoStrip>
          </NumberedStep>
        </section>
        <M365ArchiveExplainer
          title="Archive to Microsoft 365"
          points={[
            'The site stays in your Microsoft 365 tenant.',
            'Permissions and compliance settings are kept.',
            'It can be reactivated when required.',
          ]}
          notes={[
            "While the site is archived, people can't open its content.",
            'Reactivating brings the site back as it was.',
          ]}
        />
      </div>

      <div className="flex justify-end">
        <FormActions onBack={onBack} label="Archive site" available={false} />
      </div>
    </form>
  )
}

/** A numbered step inside a card: a number disc, a title and a line under it, then its fields. */
function NumberedStep({
  n,
  title,
  description,
  pill,
  children,
}: {
  n: number
  title: string
  description: string
  pill?: string
  children: React.ReactNode
}) {
  return (
    <div className="flex gap-4">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-brand-muted text-lg font-semibold text-primary" aria-hidden>
        {n}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-col">
            <h3 className="text-base font-semibold text-foreground">{title}</h3>
            <p className="text-[13px] text-muted-foreground">{description}</p>
          </div>
          {pill && <SourcePill label={pill} />}
        </div>
        {children}
      </div>
    </div>
  )
}

type AfterArchive = 'keep' | 'stub' | 'delete'

/** Replacing or deleting SharePoint content is a future capability: these
 *  say so, and nothing here changes SharePoint. */
const afterArchiveHint: Record<AfterArchive, string> = {
  keep: 'The originals stay in SharePoint. Nothing is removed.',
  stub:
    'Future capability, not implemented: each archived file would be replaced by a reference that opens it from the archive.',
  delete:
    'Future capability, not implemented: the originals would be deleted from SharePoint once the archive is verified.',
}

/**
 * PolarisX Blob Archive, files: a settings preview. SharePoint source, Azure
 * archive storage as the destination, what to select and what would happen to
 * the originals. It can't be submitted until the archive engine exists;
 * nothing is sent.
 */
function ArchiveForm({ onBack }: { onBack: () => void }) {
  const [selection, setSelection] = useState<Selection>('inactive')
  const [inactiveDays, setInactiveDays] = useState('365')
  const [afterArchive, setAfterArchive] = useState<AfterArchive>('keep')
  const [account, setAccount] = useState('')
  const [container, setContainer] = useState('')
  const [prefix, setPrefix] = useState('')

  return (
    <form
      aria-label="RenOrisX Blob Archive: files"
      onSubmit={(e) => e.preventDefault()}
      className="flex w-full flex-col gap-4"
    >
      <div className="flex flex-col gap-1">
        <FormTitle title="RenOrisX Blob Archive: files" onBack={onBack} backLabel="Archive & Restore" />
        <p className="text-sm text-muted-foreground">
          Archive SharePoint content to Azure Blob storage, with the details needed to find it and restore it later.
        </p>
      </div>

      <PreviewNotice>
        RenOrisX Blob Archive is coming soon. This preview shows its settings: nothing is archived or sent, and
        RenOrisX doesn&apos;t connect to Azure from this page. Replacing or deleting the originals after archiving
        is a future capability.
      </PreviewNotice>

      <div className="grid items-stretch gap-4 lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1.3fr)]">
        <SideCard
          side="source"
          tone="sharepoint"
          mark={<SharePointLogo className="size-7" />} /* design-ok: product mark */
          title="Source"
          description="Select the SharePoint site and the content to archive."
          pill="SharePoint Online"
        >
          <SharePointLocationFields folderHint="Leave the folder empty to archive the entire library." />
        </SideCard>
        <DirectionArrow />
        <SideCard
          side="destination"
          tone="sharepoint"
          mark={<Database className="size-6 text-primary" />} /* design-ok: destination mark */
          title="Destination"
          description="The Azure Blob container where archived content will be stored."
          pill="Azure Blob Storage"
        >
          <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)]">
            <div className="flex flex-col gap-4">
              <FormField label="Storage account" hint="Leave empty to use the archive storage your administrator set.">
                <IconInput
                  icon={Server}
                  name="storageAccount"
                  value={account}
                  onChange={(e) => setAccount(e.target.value)}
                  placeholder="polarisxarchive"
                />
              </FormField>
              <FormField label="Container">
                <IconInput
                  icon={Database}
                  name="container"
                  value={container}
                  onChange={(e) => setContainer(e.target.value)}
                  placeholder="sharepoint-archive"
                />
              </FormField>
              <FormField
                label="Path prefix (optional)"
                hint={`Files will be stored under ${prefix.trim() || 'sharepoint'}/{site}/{library}/…`}
              >
                <IconInput
                  icon={Folder}
                  name="pathPrefix"
                  value={prefix}
                  onChange={(e) => setPrefix(e.target.value)}
                  placeholder="sharepoint/finance"
                />
              </FormField>
            </div>
            <div className="hidden flex-col items-center gap-3 xl:flex">
              <BlobIllustration className="w-44" />
              <ul className="flex flex-col gap-2">
                <Assurance>Content is stored in Azure Blob storage.</Assurance>
                <Assurance>Archived files can be restored to SharePoint.</Assurance>
                <Assurance>Their SharePoint location, dates and authors are kept.</Assurance>
              </ul>
            </div>
          </div>
        </SideCard>
      </div>

      <StepCard
        icon={Settings}
        title="Archiving options"
        description="Choose what to archive, how long files must be inactive, and what happens after archiving."
      >
        <div className="grid items-start gap-x-6 gap-y-4 md:grid-cols-3">
          <SelectionFields
            selection={selection}
            onSelection={setSelection}
            inactiveDays={inactiveDays}
            onInactiveDays={setInactiveDays}
          />
          <FormField
            label="After archiving"
            hint={
              <span className={afterArchive === 'delete' ? 'text-destructive' : undefined}>
                {afterArchiveHint[afterArchive]}
              </span>
            }
          >
            <SelectBox
              name="afterArchive"
              value={afterArchive}
              onChange={(e) => setAfterArchive(e.target.value as AfterArchive)}
            >
              <option value="keep">Keep the originals</option>
              <option value="stub">Replace with an archive reference (future)</option>
              <option value="delete">Delete the originals (future)</option>
            </SelectBox>
          </FormField>
        </div>
        <div className="flex flex-col gap-3 rounded-lg border border-primary/15 bg-brand-muted/50 p-3 lg:flex-row lg:items-center">
          <p className="flex flex-1 items-start gap-2.5 text-[13px] text-foreground/80">
            <Info className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
            RenOrisX will track each file&apos;s SharePoint location, dates, authors and governance details so it
            can be found and restored later. Until then, nothing in SharePoint is changed from this page.
          </p>
          <FormActions onBack={onBack} label="Archive files" available={blobArchiveAvailable} />
        </div>
      </StepCard>
    </form>
  )
}
