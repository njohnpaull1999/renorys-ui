'use client'
// Polaris Classic: the origin/master version of components/operations/new-migration-page.tsx, kept for the Classic theme.

import { useCallback, useMemo, useState } from 'react'
import { ArrowLeft, Info, Loader2, TriangleAlert } from 'lucide-react'

import { ConceptIcon as I } from '@/lib/icons'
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
import { PageHeader } from '@/components/shared/page-header'
import { SharePointLogo } from '@/components/classic/shared/sharepoint-logo'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  DirectionLayout,
  DirectionSection,
  Field,
  identity,
  selectClass,
} from '@/components/classic/operations/migration-shared'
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
  /** A lucide concept icon, or a product mark such as `SharePointLogo`. */
  icon: React.ComponentType<React.SVGProps<SVGSVGElement>>
  /** Set while the backend can't run this type yet: shown instead of a form. */
  unavailable?: { status: string; requirement: string; detail?: string }
}

const migrationTypes: MigrationTypeOption[] = [
  {
    id: 'sharepoint',
    label: 'SharePoint',
    description: 'Migrate content from SharePoint Online.',
    icon: SharePointLogo,
  },
  {
    id: 'fileShare',
    label: 'File Share',
    description: 'Migrate files and folders, with their permissions, from an Azure file share.',
    icon: I.fileShare,
  },
  {
    id: 'onPremises',
    label: 'SharePoint On-Premises',
    description: 'Migrate content from an on-premises SharePoint environment.',
    icon: I.onPremises,
    unavailable: {
      status: 'Coming soon',
      requirement: 'SharePoint On-Premises migration requires the RENORYS On-Premises Connector.',
    },
  },
]

const emptyLocation: FileShareLocation = { account: '', share: '', path: '' }

export function NewMigrationPage({ onStarted }: { onStarted: (job: MigrationJob) => void }) {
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
    <div className="flex flex-col gap-6 px-6 py-6">
      <PageHeader title="Migrations" description="Move content into a governed RENORYS workspace." />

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

      {type === null && <MigrationTypePicker types={types} onSelect={setType} />}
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

function MigrationTypePicker({ types, onSelect }: { types: MigrationTypeOption[]; onSelect: (type: MigrationType) => void }) {
  return (
    <section aria-labelledby="migration-type-heading" className="flex flex-col gap-3">
      <h2 id="migration-type-heading" className="text-sm font-medium text-foreground">
        What do you want to migrate?
      </h2>
      <div className="grid gap-4 md:grid-cols-3">
        {types.map((t) => {
          const Icon = t.icon
          return (
            <button
              key={t.id}
              type="button"
              data-testid={`migration-type-${t.id}`}
              onClick={() => onSelect(t.id)}
              className="group flex flex-col gap-2 rounded-xl border border-border bg-card p-4 text-left transition-colors hover:border-primary/60 hover:bg-accent/40 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
            >
              <span className="flex h-6 items-center justify-between gap-2">
                <Icon
                  aria-hidden
                  className="size-5 text-muted-foreground transition-colors group-hover:text-primary"
                />
              </span>
              <span className="text-sm font-semibold text-foreground">{t.label}</span>
              <span className="text-sm text-muted-foreground">{t.description}</span>
            </button>
          )
        })}
      </div>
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
  return (
    <>
      <Field label="Storage account">
        <Input
          name={`${side}Account`}
          value={value.account}
          onChange={(e) => onChange({ ...value, account: e.target.value.trim().toLowerCase() })}
          placeholder={side === 'source' ? 'polmigsrc' : 'polmigdst'}
        />
      </Field>
      <Field label="Share">
        <Input
          name={`${side}Share`}
          value={value.share}
          onChange={(e) => onChange({ ...value, share: e.target.value.trim().toLowerCase() })}
          placeholder="hr-share"
        />
      </Field>
      <Field label={side === 'source' ? 'Directory (optional)' : 'New directory'} hint={pathHint}>
        <Input
          name={`${side}Path`}
          value={value.path}
          onChange={(e) => onChange({ ...value, path: e.target.value })}
          placeholder={side === 'source' ? 'Finance/2024' : 'Imported/Finance'}
        />
      </Field>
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
    <Field
      label="Governed RENORYS workspace"
      hint={hint ?? 'Only workspaces whose site has been provisioned are listed.'}
    >
      <select
        name={name}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={loading}
        className={selectClass}
      >
        <option value="">{loading ? 'Loading workspaces…' : 'Select a workspace'}</option>
        {destinations.map((w) => (
          <option key={w.id} value={w.id}>
            {w.displayName}
          </option>
        ))}
      </select>
    </Field>
  )
}

/**
 * The SharePoint and file-share migration form. Archive & Restore reuses the
 * file-share form for Restore, with the destination fixed to a governed
 * workspace (`fixedDestination`) and its own wording.
 */
/** Two SharePoint site addresses name the same site (case and trailing slash aside). */
function sameSite(a: string | null | undefined, b: string): boolean {
  const norm = (u: string) => u.trim().replace(/\/+$/, '').toLowerCase()
  return Boolean(a) && norm(a!) === norm(b)
}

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

  const source = fileShare ? (
    <DirectionSection side="source" icon={I.fileShare} kind={sourceKindLabel}>
      <FileShareFields
        side="source"
        value={fsSource}
        onChange={setFsSource}
        pathHint="Leave empty to migrate the whole share."
      />
    </DirectionSection>
  ) : (
    <DirectionSection side="source" icon={SharePointLogo} kind="SharePoint Online">
      <Field label="SharePoint site URL">
        <Input
          name="sourceSiteUrl"
          value={sourceSiteUrl}
          onChange={(e) => setSourceSiteUrl(e.target.value)}
          placeholder="https://cloudaventa.sharepoint.com/sites/legacy"
        />
      </Field>
      <Field label="Document library">
        <LibrarySelect
          name="sourceLibrary"
          siteUrl={sourceSiteUrl}
          value={sourceLibrary}
          onChange={setSourceLibrary}
          selectClassName={selectClass}
        />
      </Field>
      <Field label="Folder (optional)" hint="Leave empty to copy the whole library.">
        <Input
          name="sourceFolder"
          value={sourceFolder}
          onChange={(e) => setSourceFolder(e.target.value)}
          placeholder="Finance/2024"
        />
      </Field>
    </DirectionSection>
  )

  const destinationSection = fileShare ? (
    <DirectionSection
      side="destination"
      icon={fsDestKind === 'azureFiles' ? I.fileShare : I.workspaces}
      kind={fsDestKind === 'azureFiles' ? 'Azure file share' : 'Governed workspace'}
    >
      {!fixedDestination && (
        <Tabs value={fsDestKind} onValueChange={(v) => setFsDestKind(v as MigrationLocationKind)}>
          <TabsList aria-label="Destination type">
            <TabsTrigger value="azureFiles">Another file share</TabsTrigger>
            <TabsTrigger value="sharepoint">Governed workspace</TabsTrigger>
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
          <Field label="New folder" hint="Must not exist yet. Created in the site's Documents library.">
            <Input
              name="fsDestinationFolder"
              value={destinationFolder}
              onChange={(e) => setDestinationFolder(e.target.value)}
              placeholder="Imported/HR"
            />
          </Field>
          <Field
            label="Transfer method"
            hint="The Migration API imports in bulk and is faster for large shares. Permissions are applied the same way either way."
          >
            <select
              name="sharepointWriter"
              value={spWriter}
              onChange={(e) => setSpWriter(e.target.value as typeof spWriter)}
              className={selectClass}
            >
              <option value="auto">Automatic (by size)</option>
              <option value="graph">Microsoft Graph</option>
              <option value="migrationApi">SharePoint Migration API</option>
            </select>
          </Field>
        </>
      )}
    </DirectionSection>
  ) : (
    <DirectionSection side="destination" icon={SharePointLogo} kind="SharePoint Online">
      <Field
        label="SharePoint site URL"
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
        <Input
          name="destinationSiteUrl"
          value={destSiteUrl}
          onChange={(e) => setDestSiteUrl(e.target.value)}
          placeholder="https://cloudaventa.sharepoint.com/sites/projectatlas"
        />
      </Field>
      <Field label="Document library">
        <LibrarySelect
          name="destinationLibrary"
          siteUrl={spDestination?.siteUrl ?? ''}
          value={destinationLibrary}
          onChange={setDestinationLibrary}
          selectClassName={selectClass}
        />
      </Field>
      <Field label="Folder (optional)" hint="Created if it doesn't exist. Empty copies into the library root.">
        <Input
          name="destinationFolder"
          value={spDestFolder}
          onChange={(e) => setSpDestFolder(e.target.value)}
          placeholder="Imported"
        />
      </Field>
    </DirectionSection>
  )

  return (
    <form onSubmit={submit} aria-label={title ?? 'New migration'} className="flex w-full flex-col gap-5">
      <FormTitle
        title={title ?? (fileShare ? 'File share migration' : 'SharePoint migration')}
        onBack={onBack}
        backLabel={backLabel}
      />

      <div className="max-w-md">
        <Field label="Display name">
          <Input
            name="displayName"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder="e.g. Finance archive into Project Atlas"
          />
        </Field>
      </div>

      <DirectionLayout source={source} destination={destinationSection} />

      <div className="flex flex-col rounded-lg border border-border bg-card">
        <div className="flex flex-col gap-4 p-4">
          <h3 className="text-sm font-medium text-foreground">Options</h3>
          {/* One row of three controls sharing a baseline: each column is a
              label line, a control of the same height (h-8), then any hint. */}
          <div className="grid items-start gap-x-6 gap-y-4 md:grid-cols-3">
            <Field label="If a file already exists">
              <select
                name="conflictBehavior"
                value={conflictBehavior}
                onChange={(e) => setConflictBehavior(e.target.value as ConflictBehavior)}
                className={selectClass}
              >
                <option value="skip">Skip it</option>
                <option value="overwrite">Overwrite it</option>
                {!fileShare && <option value="rename">Keep both (rename)</option>}
              </select>
            </Field>
            <Field label="Start" hint="Leave empty to start now.">
              <Input
                name="scheduledAt"
                type="datetime-local"
                value={scheduledAt}
                onChange={(e) => setScheduledAt(e.target.value)}
              />
            </Field>
            <div className="flex flex-col gap-1.5">
              {/* Stands in for a label line so the checkbox sits level with
                  the controls beside it. */}
              <span className="hidden h-4 md:block" aria-hidden />
              <label className="flex h-8 items-center gap-2 text-sm text-foreground">
                <input
                  name="dryRun"
                  type="checkbox"
                  checked={dryRun}
                  onChange={(e) => setDryRun(e.target.checked)}
                  className="size-4 rounded border-input"
                />
                {fileShare ? 'Dry run — build the plan and report only' : 'Dry run — report what would be copied'}
              </label>
            </div>
          </div>

          {fileShare && (
            <label className="flex items-center gap-2 text-sm text-foreground">
              <input
                name="requireApproval"
                type="checkbox"
                checked={requireApproval}
                onChange={(e) => setRequireApproval(e.target.checked)}
                className="size-4 rounded border-input"
              />
              Plans that lose access for anyone wait for a second person to approve
            </label>
          )}
        </div>

        {/* What the migration does and doesn't carry: information, not a
            setting, so it sits apart in the card's muted footer. */}
        <div className="flex gap-2 rounded-b-lg border-t border-border bg-muted/40 px-4 py-3 text-xs text-muted-foreground">
          <Info className="mt-px size-3.5 shrink-0" aria-hidden />
          <p>
            {fileShare && fsDestKind === 'sharepoint'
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
                'not — the destination keeps its own governed access.'}
          </p>
        </div>
      </div>

      {migrationMode === 'demo' && (
        <DemoOutcomeField value={demoOutcome} onChange={setDemoOutcome} fileShare={fileShare} />
      )}

      <div className="flex items-center justify-end gap-2 border-t border-border pt-4">
        <Button type="button" variant="outline" onClick={onBack}>
          Cancel
        </Button>
        <Button type="submit" disabled={!canSubmit}>
          {submitting && <Loader2 className="mr-1.5 size-4 animate-spin" />}
          {submitLabel}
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
