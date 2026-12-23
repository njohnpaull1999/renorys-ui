'use client'

import { useCallback, useMemo, useState } from 'react'
import {
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Database,
  Folder,
  HardDrive,
  Info,
  LayoutGrid,
  Link2,
  Loader2,
  Settings,
  TriangleAlert,
} from 'lucide-react'

import { cn } from '@/lib/utils'
import { useSectionData } from '@/hooks/use-section-data'
import { canTenantWide, useEntitlements } from '@/hooks/use-entitlements'
import { ApiError, createFileShareMigration, createMigration, isApiConfigured, listWorkspaces } from '@/lib/api/client'
import type {
  ApiWorkspace,
  ConflictBehavior,
  FileShareLocation,
  MigrationJob,
  MigrationDemoOutcome,
  MigrationLocationKind,
} from '@/lib/api/types'
import { DemoOutcomeField, MigrationDemonstrationNotice, useMigrationMode } from '@/components/shared/migration-demonstration'
import { ListPageHeader } from '@/components/shared/list-page'
import { SharePointLogo } from '@/components/shared/sharepoint-logo'
import { FileShareMark, OnPremisesMark } from '@/components/shared/product-marks'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import { Button } from '@/components/ui/button'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { identity } from '@/components/operations/migration-shared'
import {
  DirectionArrow,
  FormField,
  IconInput,
  MigrationFormHeader,
  OptionsCard,
  SelectBox,
  SideCard,
  controlClass,
} from '@/components/operations/migration-form-parts'
import { LibrarySelect } from '@/components/operations/sharepoint-picker'

/**
 * New migration: pick what kind of content to move, then say where from and
 * where to.
 *
 * - **SharePoint** copies a SharePoint Online library (or a folder in it) into
 *   a governed workspace's site.
 * - **File share** copies an Azure file share directory, permissions
 *   included, into a governed workspace (or another share). The engine
 *   compiles a plan and a loss report before anything moves; a plan with
 *   blocking losses fails, and one with degraded losses waits for a second
 *   person (`PlanReviewSheet`, on Migration history).
 * - **SharePoint On-Premises** needs the PolarisX On-Premises Connector, which
 *   doesn't exist yet. It shows that and its status (`ConnectorRequired`);
 *   nothing is simulated.
 *
 * The service hands each migration to the migration engine
 * (`migration-manager/`) the moment it is created, so a successful start goes
 * straight to Migration history, where its progress is shown.
 */

type MigrationType = 'sharepoint' | 'fileShare' | 'onPremises'

interface MigrationTypeOption {
  id: MigrationType
  label: string
  description: string
  /** A full-colour source mark (components/shared/product-marks.tsx). */
  icon: React.ComponentType<React.SVGProps<SVGSVGElement>>
  /** The soft tint behind the mark. */
  tile: string
  /** Set while the backend can't run this type yet: shown instead of a form. */
  unavailable?: { status: string; requirement: string; detail?: string }
}

const migrationTypes: MigrationTypeOption[] = [
  {
    id: 'sharepoint',
    label: 'SharePoint',
    description: 'Migrate a SharePoint Online library, or a folder in it, into a governed workspace.',
    icon: SharePointLogo,
    tile: 'bg-teal-muted',
  },
  {
    id: 'fileShare',
    label: 'File Share',
    description: 'Migrate files and folders, with their permissions, from an Azure file share.',
    icon: FileShareMark,
    tile: 'bg-warning-muted',
  },
  {
    id: 'onPremises',
    label: 'SharePoint On-Premises',
    description: 'Migrate content from an on-premises SharePoint environment.',
    icon: OnPremisesMark,
    tile: 'bg-brand-muted',
    unavailable: {
      status: 'Coming soon',
      requirement: 'SharePoint On-Premises migration requires the RENORYS On-Premises Connector.',
    },
  },
]

const emptyLocation: FileShareLocation = { account: '', share: '', path: '' }

export function NewMigrationPage({
  onStarted,
  onBack,
}: {
  onStarted: (job: MigrationJob) => void
  /** Leaves the picker (e.g. back to Home). */
  onBack?: () => void
}) {
  const [type, setType] = useState<MigrationType | null>(null)
  const entitlements = useEntitlements()
  // File shares sit outside any workspace, so only tenant-wide Migration Engineers and
  // Administrators run them (the API refuses everyone else).
  const types = useMemo(() => migrationTypes.map((t) =>
    t.id === 'fileShare' && !canTenantWide(entitlements, 'migration.execute')
      ? { ...t, unavailable: { status: 'Not in your roles', requirement: 'File share migrations need the Migration Engineer or Migration Administrator role, tenant-wide. Ask your RENORYS administrator.', detail: 'Your roles let you migrate SharePoint Online content into workspaces you own.' } }
      : t), [entitlements])
  const [banner, setBanner] = useState<string | null>(null)
  const { items: workspaces, loading: workspacesLoading } = useSectionData(
    listWorkspaces,
    identity,
    undefined,
  )

  const selected = types.find((t) => t.id === type) ?? null

  const back = () => {
    setType(null)
    setBanner(null)
  }

  return (
    <div className="flex flex-col gap-6 p-4 md:px-6 md:py-5">
      {type === null && (
        <ListPageHeader
          icon={ArrowLeftRight}
          title="New Migration"
          description="Move content into a governed RENORYS workspace."
        />
      )}

      {!isApiConfigured && (
        <Alert>
          <TriangleAlert aria-hidden />
          <AlertDescription>
            No API is configured, so migrations can&apos;t be started here.
          </AlertDescription>
        </Alert>
      )}

      <MigrationDemonstrationNotice />

      {banner && (
        <Alert variant="destructive" role="alert">
          <TriangleAlert aria-hidden />
          <AlertDescription>{banner}</AlertDescription>
        </Alert>
      )}

      {type === null && <MigrationTypePicker types={types} onSelect={setType} onBack={onBack} />}
      {selected?.unavailable && <ConnectorRequired type={selected} onBack={back} />}
      {selected && !selected.unavailable && (type === 'sharepoint' || type === 'fileShare') && (
        <CreateMigrationForm
          key={type}
          kind={type === 'fileShare' ? 'azureFiles' : 'sharepoint'}
          workspaces={workspaces}
          workspacesLoading={workspacesLoading}
          onBack={back}
          onCreated={onStarted}
          onError={setBanner}
        />
      )}
    </div>
  )
}

function MigrationTypePicker({
  types,
  onSelect,
  onBack,
}: {
  types: MigrationTypeOption[]
  onSelect: (type: MigrationType) => void
  onBack?: () => void
}) {
  return (
    <section aria-labelledby="migration-type-heading" className="flex flex-col gap-5">
      <div className="flex items-center gap-4 rounded-xl border border-primary/20 bg-brand-muted/50 px-5 py-4">
        <Info className="size-7 shrink-0 text-primary" strokeWidth={1.75} aria-hidden /> {/* design-ok: banner icon, as in the design */}
        <div className="flex flex-col gap-0.5">
          <p className="text-base font-semibold text-foreground">Migrate your content to Microsoft 365</p>
          <p className="text-sm text-muted-foreground">
            Choose the source of your content. Every migration runs under your organisation&apos;s
            governance policies and is tracked in Migration history.
          </p>
        </div>
      </div>

      <h2 id="migration-type-heading" className="text-xl font-bold tracking-tight text-foreground">
        What do you want to migrate?
      </h2>

      <div className="grid gap-4 lg:grid-cols-3">
        {types.map((t) => {
          const Icon = t.icon
          return (
            <button
              key={t.id}
              type="button"
              data-testid={`migration-type-${t.id}`}
              onClick={() => onSelect(t.id)}
              className="group flex flex-col rounded-xl border border-border/80 bg-card p-6 text-left shadow-xs transition-all duration-150 hover:border-primary/50 hover:bg-brand-muted/30 hover:shadow-sm focus-visible:ring-3 focus-visible:ring-ring/40 focus-visible:outline-none"
            >
              <span className="flex items-start justify-between gap-2">
                <span
                  className={cn('flex size-16 items-center justify-center rounded-2xl', t.tile)} // design-ok: migration source mark
                  aria-hidden
                >
                  <Icon className="size-11" /> {/* design-ok: product/source mark */}
                </span>
                <ChevronRight className="size-6" style={{ color: 'var(--mark-blue)' }} strokeWidth={2.25} aria-hidden /> {/* design-ok: card chevron */}
              </span>
              <span className="mt-4 text-lg font-bold tracking-tight text-foreground">{t.label}</span>
              <span className="mt-1 text-sm text-muted-foreground">{t.description}</span>
            </button>
          )
        })}
      </div>

      {onBack && (
        <div className="flex items-center border-t border-border/70 pt-5">
          <Button variant="outline" size="lg" onClick={onBack} className="bg-card px-4">
            <ChevronLeft data-icon="inline-start" />
            Back
          </Button>
        </div>
      )}
    </section>
  )
}

export function FormTitle({
  title,
  onBack,
  backLabel = 'All migration types',
}: {
  title: string
  onBack: () => void
  backLabel?: string
}) {
  return (
    // Pulled up a little: the page's gap-6 plus the ghost button's own
    // padding left more space under the page description than needed.
    <div className="-mt-2 flex flex-col items-start gap-1">
      <Button type="button" variant="ghost" size="sm" onClick={onBack} className="-ml-2">
        <ArrowLeft className="mr-1.5 size-4" />
        {backLabel}
      </Button>
      <h2 className="text-base font-semibold text-foreground">{title}</h2>
    </div>
  )
}

/** Account, share and directory inputs for one side of a file-share migration. */
function FileShareFields({
  side,
  value,
  onChange,
  pathHint,
}: {
  side: 'source' | 'destination'
  value: FileShareLocation
  onChange: (next: FileShareLocation) => void
  pathHint: string
}) {
  const destination = side === 'destination'
  return (
    <>
      <FormField label="Storage account" required>
        <IconInput
          icon={Database}
          name={`${side}Account`}
          value={value.account}
          onChange={(e) => onChange({ ...value, account: e.target.value.trim().toLowerCase() })}
          placeholder={destination ? 'polmigdst' : 'polmigsrc'}
        />
      </FormField>
      <FormField label="File share" required>
        <IconInput
          icon={HardDrive}
          name={`${side}Share`}
          value={value.share}
          onChange={(e) => onChange({ ...value, share: e.target.value.trim().toLowerCase() })}
          placeholder="hr-share"
        />
      </FormField>
      <FormField label={destination ? 'New directory' : 'Directory (optional)'} required={destination} hint={pathHint}>
        <IconInput
          icon={Folder}
          name={`${side}Path`}
          value={value.path}
          onChange={(e) => onChange({ ...value, path: e.target.value })}
          placeholder={destination ? 'Imported/Finance' : 'Finance/2024'}
        />
      </FormField>
    </>
  )
}

function WorkspaceSelect({
  name,
  value,
  onChange,
  destinations,
  loading,
  hint,
}: {
  name: string
  value: string
  onChange: (id: string) => void
  destinations: ApiWorkspace[]
  loading: boolean
  hint?: string
}) {
  return (
    <FormField
      label="Governed RENORYS workspace"
      required
      info="Content always lands in a governed workspace, so it is under its policies from the start."
      hint={hint ?? 'Only workspaces whose site has been provisioned are listed.'}
    >
      <SelectBox
        icon={LayoutGrid}
        name={name}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={loading}
      >
        <option value="">{loading ? 'Loading workspaces…' : 'Select a workspace'}</option>
        {destinations.map((w) => (
          <option key={w.id} value={w.id}>
            {w.displayName}
          </option>
        ))}
      </SelectBox>
    </FormField>
  )
}

/** Two SharePoint site addresses name the same site (case and trailing slash aside). */
function sameSite(a: string | null | undefined, b: string): boolean {
  const norm = (u: string) => u.trim().replace(/\/+$/, '').toLowerCase()
  return Boolean(a) && norm(a!) === norm(b)
}

/**
 * The SharePoint and file-share migration form. Archive & Restore reuses the
 * file-share form for Restore, with the destination fixed to a governed
 * workspace (`fixedDestination`) and its own wording.
 */
export function CreateMigrationForm({
  kind,
  workspaces,
  workspacesLoading,
  onBack,
  onCreated,
  onError,
  fixedDestination,
  title,
  backLabel,
  submitLabel = 'Start migration',
  sourceKindLabel = 'Azure file share',
}: {
  kind: MigrationLocationKind
  workspaces: ApiWorkspace[]
  workspacesLoading: boolean
  onBack: () => void
  onCreated: (job: MigrationJob) => void
  onError: (message: string | null) => void
  /** File shares only: skip the destination choice and always use this one. */
  fixedDestination?: MigrationLocationKind
  title?: string
  backLabel?: string
  submitLabel?: string
  /** File shares only: what the source side is called. */
  sourceKindLabel?: string
}) {
  const [fsSource, setFsSource] = useState<FileShareLocation>(emptyLocation)
  const [fsDestination, setFsDestination] = useState<FileShareLocation>(emptyLocation)
  /** Where a file share goes: another share, or a governed workspace's site. */
  const [fsDestKind, setFsDestKind] = useState<MigrationLocationKind>(fixedDestination ?? 'azureFiles')
  const [spWriter, setSpWriter] = useState<'auto' | 'graph' | 'migrationApi'>('auto')
  const [requireApproval, setRequireApproval] = useState(true)
  const [displayName, setDisplayName] = useState('')
  const [sourceSiteUrl, setSourceSiteUrl] = useState('')
  const [sourceLibrary, setSourceLibrary] = useState('Documents')
  const [sourceFolder, setSourceFolder] = useState('')
  const [destinationWorkspaceId, setDestinationWorkspaceId] = useState('')
  /** File-share destination folder (a new folder in the workspace's Documents library). */
  const [destinationFolder, setDestinationFolder] = useState('')
  /** SharePoint destination, laid out like the source: site URL, library, folder. */
  const [destSiteUrl, setDestSiteUrl] = useState('')
  const [destinationLibrary, setDestinationLibrary] = useState('Documents')
  const [spDestFolder, setSpDestFolder] = useState('')
  const [conflictBehavior, setConflictBehavior] = useState<ConflictBehavior>('skip')
  const [dryRun, setDryRun] = useState(false)
  const [scheduledAt, setScheduledAt] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const migrationMode = useMigrationMode()
  const [demoOutcome, setDemoOutcome] = useState<MigrationDemoOutcome>('success')

  // Only workspaces with a site can receive content.
  const destinations = useMemo(() => workspaces.filter((w) => w.siteUrl), [workspaces])
  const destination = destinations.find((w) => w.id === destinationWorkspaceId)

  const fileShare = kind === 'azureFiles'
  // The SharePoint destination is typed like the source, but must be a governed
  // workspace's site: the URL is matched to one, and nothing else is accepted.
  const spDestination = destinations.find((w) => sameSite(w.siteUrl, destSiteUrl))
  const canSubmit =
    isApiConfigured &&
    displayName.trim().length > 0 &&
    (fileShare
      ? Boolean(fsSource.account && fsSource.share) &&
        (fsDestKind === 'azureFiles'
          ? Boolean(fsDestination.account && fsDestination.share && fsDestination.path.trim())
          : destinationWorkspaceId.length > 0 && destinationFolder.trim().length > 0)
      : sourceSiteUrl.trim().length > 0 &&
        sourceLibrary.length > 0 &&
        Boolean(spDestination) &&
        destinationLibrary.length > 0) &&
    !submitting

  const submit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault()
      if (!canSubmit) return
      setSubmitting(true)
      onError(null)
      const startAt = scheduledAt ? new Date(scheduledAt).toISOString() : null
      try {
        let job: MigrationJob
        if (fileShare) {
          const clean = (l: FileShareLocation) => ({ ...l, path: l.path.trim().replace(/^\/+|\/+$/g, '') })
          job = await createFileShareMigration({
            displayName: displayName.trim(),
            source: clean(fsSource),
            ...(fsDestKind === 'azureFiles'
              ? { destination: clean(fsDestination) }
              : { destinationWorkspaceId, destinationFolder: destinationFolder.trim(), sharepointWriter: spWriter }),
            conflictBehavior: conflictBehavior === 'rename' ? 'skip' : conflictBehavior,
            dryRun,
            requireApproval,
            scheduledAt: startAt,
            ...(migrationMode === 'demo' ? { demoOutcome } : {}),
          })
        } else {
          job = await createMigration({
            displayName: displayName.trim(),
            sourceSiteUrl: sourceSiteUrl.trim(),
            sourceLibrary: sourceLibrary.trim() || 'Documents',
            sourceFolder: sourceFolder.trim(),
            destinationWorkspaceId: spDestination?.id ?? '',
            destinationLibrary,
            destinationFolder: spDestFolder.trim(),
            conflictBehavior,
            dryRun,
            scheduledAt: startAt,
            ...(migrationMode === 'demo' ? { demoOutcome } : {}),
          })
        }
        onCreated(job)
      } catch (cause) {
        onError(cause instanceof ApiError ? cause.message : 'Could not start the migration.')
        setSubmitting(false)
      }
    },
    [
      canSubmit,
      fileShare,
      fsSource,
      fsDestination,
      fsDestKind,
      spWriter,
      requireApproval,
      displayName,
      sourceSiteUrl,
      sourceLibrary,
      sourceFolder,
      destinationWorkspaceId,
      destinationFolder,
      destinationLibrary,
      spDestination,
      spDestFolder,
      conflictBehavior,
      dryRun,
      scheduledAt,
      migrationMode,
      demoOutcome,
      onCreated,
      onError,
    ],
  )

  // Where the form is up to, for the step indicator: options have defaults,
  // so once both sides are filled in it is ready to review and start.
  const sourceDone =
    displayName.trim().length > 0 &&
    (fileShare ? Boolean(fsSource.account && fsSource.share) : sourceSiteUrl.trim().length > 0)
  const destinationDone = fileShare
    ? fsDestKind === 'azureFiles'
      ? Boolean(fsDestination.account && fsDestination.share && fsDestination.path.trim())
      : destinationWorkspaceId.length > 0 && destinationFolder.trim().length > 0
    : Boolean(spDestination)
  const step = !sourceDone ? 0 : !destinationDone ? 1 : 3

  const source = fileShare ? (
    <SideCard
      side="source"
      tone="fileShare"
      mark={<FileShareMark className="size-7" />} /* design-ok: product mark */
      title="Source"
      description="Select the Azure file share to migrate."
      pill={sourceKindLabel}
    >
      <FileShareFields
        side="source"
        value={fsSource}
        onChange={setFsSource}
        pathHint="Leave empty to migrate the whole share."
      />
    </SideCard>
  ) : (
    <SideCard
      side="source"
      tone="sharepoint"
      mark={<SharePointLogo className="size-7" />} /* design-ok: product mark */
      title="Source"
      description="Select the SharePoint site, library or folder to migrate."
      pill="SharePoint Online"
    >
      <FormField
        label="SharePoint site URL"
        required
        info="The full address of the site the library is in."
        hint="e.g. https://cloudaventa.sharepoint.com/sites/Finance"
      >
        <IconInput
          icon={Link2}
          name="sourceSiteUrl"
          value={sourceSiteUrl}
          onChange={(e) => setSourceSiteUrl(e.target.value)}
          placeholder="https://cloudaventa.sharepoint.com/sites/legacy"
        />
      </FormField>
      <FormField label="Document library" required info="Every document library on the site is listed.">
        <LibrarySelect
          name="sourceLibrary"
          siteUrl={sourceSiteUrl}
          value={sourceLibrary}
          onChange={setSourceLibrary}
          selectClassName={controlClass}
        />
      </FormField>
      <FormField label="Folder (optional)" hint="Leave empty to copy the whole library.">
        <IconInput
          icon={Folder}
          name="sourceFolder"
          value={sourceFolder}
          onChange={(e) => setSourceFolder(e.target.value)}
          placeholder="Finance/2024"
        />
      </FormField>
    </SideCard>
  )

  const destinationSection = fileShare ? (
    <SideCard
      side="destination"
      tone="governed"
      mark={
        fsDestKind === 'azureFiles' ? (
          <FileShareMark className="size-7" /> // design-ok: product mark
        ) : (
          <LayoutGrid className="size-6 text-teal" /> // design-ok: destination mark
        )
      }
      title="Destination"
      description={fsDestKind === 'azureFiles' ? 'Select the target file share.' : 'Select the governed RENORYS workspace.'}
      pill={fsDestKind === 'azureFiles' ? 'Azure file share' : 'Governed workspace'}
    >
      {!fixedDestination && (
        <Tabs value={fsDestKind} onValueChange={(v) => setFsDestKind(v as MigrationLocationKind)}>
          <TabsList aria-label="Destination type" className="h-9">
            <TabsTrigger
              value="azureFiles"
              className="px-4 data-active:bg-primary data-active:text-primary-foreground"
            >
              Another file share
            </TabsTrigger>
            <TabsTrigger
              value="sharepoint"
              className="px-4 data-active:bg-primary data-active:text-primary-foreground"
            >
              Governed workspace
            </TabsTrigger>
          </TabsList>
        </Tabs>
      )}
      {fsDestKind === 'azureFiles' ? (
        <FileShareFields
          side="destination"
          value={fsDestination}
          onChange={setFsDestination}
          pathHint="Must not exist yet. Its parent must."
        />
      ) : (
        <>
          <WorkspaceSelect
            name="fsDestinationWorkspaceId"
            value={destinationWorkspaceId}
            onChange={setDestinationWorkspaceId}
            destinations={destinations}
            loading={workspacesLoading}
            hint={destination?.siteUrl ?? undefined}
          />
          <FormField
            label="New folder"
            required
            hint="Must not exist yet. Created in the site's Documents library."
          >
            <IconInput
              icon={Folder}
              name="fsDestinationFolder"
              value={destinationFolder}
              onChange={(e) => setDestinationFolder(e.target.value)}
              placeholder="Imported/HR"
            />
          </FormField>
          <FormField
            label="Transfer method"
            info="The Migration API imports in bulk and is faster for large shares. Permissions are applied the same way either way."
          >
            <SelectBox
              name="sharepointWriter"
              value={spWriter}
              onChange={(e) => setSpWriter(e.target.value as typeof spWriter)}
            >
              <option value="auto">Automatic (by size)</option>
              <option value="graph">Microsoft Graph</option>
              <option value="migrationApi">SharePoint Migration API</option>
            </SelectBox>
          </FormField>
        </>
      )}
    </SideCard>
  ) : (
    <SideCard
      side="destination"
      tone="governed"
      mark={<SharePointLogo className="size-7" />} /* design-ok: product mark */
      title="Destination"
      description="Select the SharePoint site, library or folder to migrate into."
      pill="SharePoint Online"
    >
      <FormField
        label="SharePoint site URL"
        required
        info="The full address of a governed RENORYS workspace's site."
        hint={
          destSiteUrl.trim() && !spDestination ? (
            <span className="text-destructive" data-testid="destination-not-governed">
              Not a governed workspace&apos;s site. Content can only be migrated into a governed RENORYS workspace.
            </span>
          ) : spDestination ? (
            <span data-testid="destination-workspace">Governed workspace: {spDestination.displayName}</span>
          ) : workspacesLoading ? (
            'Loading governed workspaces…'
          ) : (
            'e.g. https://cloudaventa.sharepoint.com/sites/ProjectAtlas'
          )
        }
      >
        <IconInput
          icon={Link2}
          name="destinationSiteUrl"
          value={destSiteUrl}
          onChange={(e) => setDestSiteUrl(e.target.value)}
          placeholder="https://cloudaventa.sharepoint.com/sites/projectatlas"
        />
      </FormField>
      <FormField label="Document library" required info="Every document library on the workspace's site is listed.">
        <LibrarySelect
          name="destinationLibrary"
          siteUrl={spDestination?.siteUrl ?? ''}
          value={destinationLibrary}
          onChange={setDestinationLibrary}
          selectClassName={controlClass}
        />
      </FormField>
      <FormField label="Folder (optional)" hint="Created if it doesn't exist. Empty copies into the library root.">
        <IconInput
          icon={Folder}
          name="destinationFolder"
          value={spDestFolder}
          onChange={(e) => setSpDestFolder(e.target.value)}
          placeholder="Imported"
        />
      </FormField>
    </SideCard>
  )

  const note =
    fileShare && fsDestKind === 'sharepoint'
      ? 'SharePoint has no Deny, so permissions are rewritten: people get at most what they have ' +
        'at the source, and where a Deny carves someone out of a group, the rest of the group ' +
        'gets access through a new security group RENORYS creates. Anything that would widen ' +
        'access stops the whole job before a file moves.'
      : fileShare
        ? 'Every file and folder keeps its permissions exactly, Deny entries included, and access ' +
          'is never widened: anything that would widen it stops the whole job before a file ' +
          'moves. The destination is re-read afterwards and checked against the plan.'
        : 'Files, folders and created/modified dates are copied, and every file is checked ' +
          'against the source afterwards. Version history, authorship and item permissions are ' +
          'not — the destination keeps its own governed access.'

  const formTitle = title ?? (fileShare ? 'File share migration' : 'SharePoint migration')
  const formDescription = !fileShare
    ? 'Migrate a SharePoint Online library, or a folder in it, into a governed RENORYS workspace.'
    : fixedDestination === 'sharepoint'
      ? "Restore files, with their permissions, from an Azure file share into a governed workspace's site."
      : 'Migrate files and folders from an Azure file share into another share or a governed RENORYS workspace.'

  return (
    <form onSubmit={submit} aria-label={title ?? 'New migration'} className="flex w-full flex-col gap-5">
      <MigrationFormHeader
        mark={
          fileShare ? (
            <FileShareMark className="size-10" />
          ) : (
            <ArrowLeftRight className="size-8 text-primary" strokeWidth={2.25} /> // design-ok: form mark
          )
        }
        title={formTitle}
        description={formDescription}
        onBack={onBack}
        backLabel={backLabel}
        step={step}
      />

      <FormField label="Display name" required className="max-w-2xl">
        <IconInput
          name="displayName"
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
          placeholder="e.g. Finance archive into Project Atlas"
        />
      </FormField>

      <div className="grid items-stretch gap-4 lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
        {source}
        <DirectionArrow />
        {destinationSection}
      </div>

      <OptionsCard icon={Settings} note={note}>
        <div className="grid items-start gap-x-6 gap-y-4 md:grid-cols-3">
          <FormField label="If a file already exists">
            <SelectBox
              name="conflictBehavior"
              value={conflictBehavior}
              onChange={(e) => setConflictBehavior(e.target.value as ConflictBehavior)}
            >
              <option value="skip">Skip it</option>
              <option value="overwrite">Overwrite it</option>
              {!fileShare && <option value="rename">Keep both (rename)</option>}
            </SelectBox>
          </FormField>
          <FormField label="Start" hint="Leave empty to start now.">
            <IconInput
              name="scheduledAt"
              type="datetime-local"
              value={scheduledAt}
              onChange={(e) => setScheduledAt(e.target.value)}
            />
          </FormField>
          <div className="flex flex-col gap-1.5">
            {/* Stands in for a label line so the checkbox sits level with
                the controls beside it. */}
            <span className="hidden h-5 md:block" aria-hidden />
            <label className="flex h-10 items-center gap-2.5 text-sm text-foreground">
              <input
                name="dryRun"
                type="checkbox"
                checked={dryRun}
                onChange={(e) => setDryRun(e.target.checked)}
                className="size-4 rounded border-input accent-primary"
              />
              {fileShare ? 'Dry run — build the plan and report only' : 'Dry run — report what would be copied'}
              <span
                title="Nothing is copied: the engine reports what it would do."
                className="inline-flex text-muted-foreground"
              >
                <Info className="size-4" aria-hidden />
              </span>
            </label>
          </div>
        </div>

        {fileShare && (
          <label className="flex items-center gap-2.5 text-sm text-foreground">
            <input
              name="requireApproval"
              type="checkbox"
              checked={requireApproval}
              onChange={(e) => setRequireApproval(e.target.checked)}
              className="size-4 rounded border-input accent-primary"
            />
            Plans that lose access for anyone wait for a second person to approve
            <span
              title="A loss report is compiled before anything moves; losses of access need a second person's approval on Migration history."
              className="inline-flex text-muted-foreground"
            >
              <Info className="size-4" aria-hidden />
            </span>
          </label>
        )}
      </OptionsCard>

      {migrationMode === 'demo' && (
        <DemoOutcomeField value={demoOutcome} onChange={setDemoOutcome} fileShare={fileShare} />
      )}

      <div className="flex items-center justify-end gap-2">
        <Button type="button" variant="outline" size="lg" className="bg-card px-5" onClick={onBack}>
          Cancel
        </Button>
        <Button type="submit" size="lg" className="px-5" disabled={!canSubmit}>
          {submitting && <Loader2 className="animate-spin" aria-hidden />}
          {submitLabel}
          {!submitting && <ArrowRight data-icon="inline-end" aria-hidden />}
        </Button>
      </div>
    </form>
  )
}

/**
 * What a migration type shows while its backend connector doesn't exist: why
 * it can't be used and its status. Nothing is simulated and nothing is sent.
 * Once the connector exists, drop the type's `unavailable` and give it a form.
 */
function ConnectorRequired({
  type,
  onBack,
}: {
  type: MigrationTypeOption
  onBack: () => void
}) {
  const Icon = type.icon
  return (
    <div className="flex w-full flex-col gap-5">
      <FormTitle title={`${type.label} migration`} onBack={onBack} />
      <Empty
        data-testid="migration-connector-required"
        className="rounded-xl border border-border bg-card py-12"
      >
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <Icon />
          </EmptyMedia>
          <EmptyTitle>{type.unavailable?.requirement}</EmptyTitle>
          <EmptyDescription>
            {type.unavailable?.detail ?? (
              <>Until it is available, content can&apos;t be migrated from this source. SharePoint
              Online and file share migrations are available now.</>
            )}
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
      <div className="flex items-center justify-end">
        <Button type="button" variant="outline" onClick={onBack}>
          Choose another migration type
        </Button>
      </div>
    </div>
  )
}
