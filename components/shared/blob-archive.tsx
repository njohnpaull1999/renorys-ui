'use client'

import { useEffect, useState } from 'react'
import {
  ChevronRight,
  CircleAlert,
  CircleCheck,
  Database,
  File,
  Folder,
  FolderOpen,
  Info,
  Library,
  Link2,
  Loader2,
  RotateCcw,
  Server,
  Settings,
} from 'lucide-react'

import { cn } from '@/lib/utils'
import { ApiError, isApiConfigured, listSharePointItems, listSharePointLibraries } from '@/lib/api/client'
import type { SharePointEntry, SharePointLibrary } from '@/lib/api/types'
import {
  getBlobArchiveConfig,
  getBlobArchiveJob,
  getBlobArchivedFile,
  listBlobArchivedFiles,
  rehydrateBlobFile,
  startBlobArchive,
  type BlobAccessTier,
  type BlobArchiveConfig,
  type BlobArchiveJob,
  type BlobArchiveMode,
  type BlobArchivedFile,
} from '@/lib/api/blob-archive'
import { SharePointLogo } from '@/components/shared/sharepoint-logo'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button, buttonVariants } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { formatBytes, formatDateTime } from '@/components/operations/migration-shared'
import {
  DirectionArrow,
  FormField,
  IconInput,
  SelectBox,
  SideCard,
} from '@/components/operations/migration-form-parts'
import { BlobIllustration } from '@/components/operations/archive-illustrations'
import { FormTitle } from '@/components/operations/new-migration-page'

function message(cause: unknown, fallback: string) {
  return cause instanceof ApiError ? cause.message : fallback
}

/** The service's Blob Archive settings, or null while loading / without an API. */
export function useBlobArchiveConfig(): BlobArchiveConfig | null {
  const [config, setConfig] = useState<BlobArchiveConfig | null>(null)
  useEffect(() => {
    if (!isApiConfigured) return
    const controller = new AbortController()
    getBlobArchiveConfig(controller.signal)
      .then(setConfig)
      .catch(() => !controller.signal.aborted && setConfig(null))
    return () => controller.abort()
  }, [])
  return config
}

const MODE_HINT: Record<BlobArchiveMode, string> = {
  replace:
    'Each file is copied, checked, and replaced by a small stub (<name>.url) that brings it back. The original goes to the site recycle bin.',
  keep: 'Each file is copied and a stub is added next to it; the original stays where it is.',
}

/**
 * RENORYS Blob Archive: pick a site and library, a file or folder in it, and
 * a storage account and container; archive; watch the job.
 */
export function BlobArchiveForm({ onBack, onShowArchived }: { onBack: () => void; onShowArchived: () => void }) {
  const config = useBlobArchiveConfig()
  const [siteUrl, setSiteUrl] = useState('')
  const [libraries, setLibraries] = useState<SharePointLibrary[] | null>(null)
  const [libraryId, setLibraryId] = useState('')
  const [connecting, setConnecting] = useState(false)
  const [path, setPath] = useState('')
  const [account, setAccount] = useState('')
  const [container, setContainer] = useState('')
  const [mode, setMode] = useState<BlobArchiveMode>('replace')
  const [tier, setTier] = useState<BlobAccessTier>('Cool')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [job, setJob] = useState<BlobArchiveJob | null>(null)

  useEffect(() => {
    if (!config) return
    setAccount((a) => a || config.defaultAccount)
    setContainer((c) => c || config.defaultContainer)
  }, [config])

  const library = libraries?.find((l) => l.id === libraryId) ?? null

  const connect = async () => {
    setError(null)
    setConnecting(true)
    setLibraries(null)
    setLibraryId('')
    try {
      const libs = await listSharePointLibraries(siteUrl.trim())
      setLibraries(libs)
      setLibraryId(libs.find((l) => l.name === 'Documents')?.id ?? libs[0]?.id ?? '')
      if (libs.length === 0) setError('That site has no document libraries.')
    } catch (c) {
      setError(message(c, "Couldn't connect to that site."))
    } finally {
      setConnecting(false)
    }
  }

  const submit = async () => {
    if (!library) return
    setError(null)
    setSubmitting(true)
    try {
      setJob(
        await startBlobArchive({
          siteUrl: siteUrl.trim(),
          driveId: library.id,
          library: library.name,
          path: path.trim(),
          storageAccount: account.trim(),
          container: container.trim(),
          mode,
          tier,
        }),
      )
    } catch (c) {
      setError(message(c, "Couldn't start the archive."))
    } finally {
      setSubmitting(false)
    }
  }

  // Administrators choose the destination; everyone else archives to the configured default.
  const chooses = Boolean(config?.isAdmin)
  const ready = Boolean(library && path.trim() && (!chooses || (account.trim() && container.trim())))
  const unavailable = !isApiConfigured || (config !== null && !config.available)

  return (
    <form
      aria-label="RENORYS Blob Archive: files"
      onSubmit={(e) => {
        e.preventDefault()
        if (ready && !submitting) void submit()
      }}
      className="flex w-full flex-col gap-4"
    >
      <div className="flex flex-col gap-1">
        <FormTitle title="RENORYS Blob Archive: files" onBack={onBack} backLabel="Archive & Restore" />
        <p className="text-sm text-muted-foreground">
          Move SharePoint files to Azure Blob storage. A small stub stays in each file&apos;s place, so anyone with
          access can bring it back when they need it.
        </p>
      </div>

      {unavailable && (
        <Alert>
          <Info aria-hidden />
          <AlertDescription>
            {isApiConfigured
              ? config?.disabled
                ? 'Blob Archive is turned off for this service. A Service Administrator can turn it on in Settings.'
                : 'Blob Archive needs Microsoft 365 writes switched on in RENORYS (GRAPH_ENABLED).'
              : 'No API is configured, so files can’t be archived here.'}
          </AlertDescription>
        </Alert>
      )}
      {config?.simulated && config.available && (
        <p
          className="rounded-lg border border-warning/40 bg-warning-muted/40 px-3 py-2 text-sm text-foreground"
          data-testid="blob-demo-note"
        >
          <span className="font-medium">Simulated: Demonstration Mode.</span> The site&apos;s files are listed from
          SharePoint; nothing is written to or removed from SharePoint and nothing is stored in Azure.
        </p>
      )}
      {config && !config.live && !config.simulated && config.available && (
        <Alert>
          <Info aria-hidden />
          <AlertDescription>
            Demo mode: this API has no Microsoft 365 credentials, so the sites and storage are simulated.
          </AlertDescription>
        </Alert>
      )}

      <div className="grid items-stretch gap-4 lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
        <SideCard
          side="source"
          tone="sharepoint"
          mark={<SharePointLogo className="size-7" />} /* design-ok: product mark */
          title="Source"
          description="Connect to the site, then choose the library and the file or folder to archive."
          pill="SharePoint Online"
        >
          <FormField label="SharePoint site URL" required>
            <div className="flex gap-2">
              <div className="flex-1">
                <IconInput
                  icon={Link2}
                  name="sourceSiteUrl"
                  value={siteUrl}
                  onChange={(e) => {
                    setSiteUrl(e.target.value)
                    setLibraries(null)
                  }}
                  placeholder="https://cloudaventa.sharepoint.com/sites/finance"
                  data-testid="blob-site-url"
                />
              </div>
              <Button
                type="button"
                variant="outline"
                disabled={!siteUrl.trim() || connecting || unavailable}
                onClick={() => void connect()}
                data-testid="blob-connect"
              >
                {connecting && <Loader2 className="animate-spin" aria-hidden />}
                Connect
              </Button>
            </div>
          </FormField>
          <FormField label="Library" required hint={libraries ? undefined : 'Connect to list the site’s libraries.'}>
            <SelectBox
              icon={Library}
              name="sourceLibrary"
              value={libraryId}
              disabled={!libraries?.length}
              onChange={(e) => {
                setLibraryId(e.target.value)
                setPath('')
              }}
              data-testid="blob-library"
            >
              {!libraries && <option value="">—</option>}
              {libraries?.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </SelectBox>
          </FormField>
          <FormField
            label="File or folder path"
            required
            hint="Inside the library, e.g. Finance/2023 or Finance/2023/Budget 2023.xlsx. Pick from the list below or type it."
          >
            <IconInput
              icon={FolderOpen}
              name="sourcePath"
              value={path}
              onChange={(e) => setPath(e.target.value)}
              placeholder="Finance/2023"
              data-testid="blob-path"
            />
          </FormField>
          {library && <PathPicker siteUrl={siteUrl.trim()} library={library.name} path={path} onPick={setPath} />}
        </SideCard>
        <DirectionArrow />
        <SideCard
          side="destination"
          tone="sharepoint"
          mark={<Database className="size-6 text-primary" />} /* design-ok: destination mark */
          title="Destination"
          description="The Azure Blob storage account and container to archive to."
          pill="Azure Blob Storage"
        >
          {chooses ? (
            <>
              <FormField
                label="Storage account"
                required
                hint={
                  config?.accounts.length
                    ? `Allowed: ${config.accounts.join(', ')}`
                    : 'RENORYS needs the Storage Blob Data Contributor role on it.'
                }
              >
                <IconInput
                  icon={Server}
                  name="storageAccount"
                  value={account}
                  onChange={(e) => setAccount(e.target.value.toLowerCase())}
                  placeholder="cloudaventaarchive"
                  data-testid="blob-account"
                />
              </FormField>
              <FormField label="Container" required hint="Created if it doesn't exist yet.">
                <IconInput
                  icon={Database}
                  name="container"
                  value={container}
                  onChange={(e) => setContainer(e.target.value.toLowerCase())}
                  placeholder="sharepoint-archive"
                  data-testid="blob-container"
                />
              </FormField>
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="blob-default-destination">
              {config?.destinationConfigured === false
                ? 'No archive storage is set up yet. Ask an Archive & Restore administrator.'
                : 'Files go to your organisation’s archive storage, chosen by your administrators.'}
            </p>
          )}
          <FormField label="Access tier" hint="Cool suits files that are rarely opened; Hot rehydrates fastest.">
            <SelectBox name="tier" value={tier} onChange={(e) => setTier(e.target.value as BlobAccessTier)}>
              <option value="Cool">Cool</option>
              <option value="Hot">Hot</option>
              <option value="Cold">Cold</option>
            </SelectBox>
          </FormField>
          <div className="hidden justify-center xl:flex">
            <BlobIllustration className="w-36" />
          </div>
        </SideCard>
      </div>

      <section
        aria-label="Archiving options"
        className="flex flex-col gap-4 rounded-xl border border-border/70 bg-card p-5 shadow-xs"
      >
        <div className="flex items-center gap-2">
          <Settings className="size-4 text-primary" aria-hidden />
          <h3 className="text-base font-semibold text-foreground">After archiving</h3>
        </div>
        <FormField label="The originals" hint={MODE_HINT[mode]}>
          <SelectBox name="mode" value={mode} onChange={(e) => setMode(e.target.value as BlobArchiveMode)}>
            <option value="replace">Replace each file with a rehydration stub</option>
            <option value="keep">Keep the originals and add a stub</option>
          </SelectBox>
        </FormField>
        {error && (
          <Alert variant="destructive" role="alert">
            <CircleAlert aria-hidden />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        {job ? (
          <JobProgress initial={job} onShowArchived={onShowArchived} />
        ) : (
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" onClick={onBack}>
              Cancel
            </Button>
            <Button type="submit" disabled={!ready || submitting || unavailable} data-testid="blob-archive-submit">
              {submitting && <Loader2 className="animate-spin" aria-hidden />}
              Archive to blob
            </Button>
          </div>
        )}
      </section>
    </form>
  )
}

/** One level of the library at a time; click a folder to open it, a file or "Use this folder" to choose. */
function PathPicker({
  siteUrl,
  library,
  path,
  onPick,
}: {
  siteUrl: string
  library: string
  path: string
  onPick: (path: string) => void
}) {
  const [folder, setFolder] = useState('')
  const [items, setItems] = useState<SharePointEntry[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setFolder('')
  }, [library, siteUrl])

  useEffect(() => {
    const controller = new AbortController()
    setItems(null)
    setError(null)
    listSharePointItems(siteUrl, library, folder, controller.signal)
      .then((l) => setItems(l.items.filter((i) => !i.name.toLowerCase().endsWith('.url'))))
      .catch((c) => !controller.signal.aborted && setError(message(c, "Couldn't load this folder.")))
    return () => controller.abort()
  }, [siteUrl, library, folder])

  const crumbs = folder ? folder.split('/') : []
  return (
    <div className="flex flex-col rounded-lg border border-border/70" data-testid="blob-path-picker">
      <div className="flex flex-wrap items-center gap-1 border-b border-border/70 px-3 py-2 text-xs">
        <button type="button" className="font-medium text-primary hover:underline" onClick={() => setFolder('')}>
          {library}
        </button>
        {crumbs.map((c, i) => (
          <span key={i} className="flex items-center gap-1">
            <ChevronRight className="size-3.5 text-muted-foreground" aria-hidden />
            <button
              type="button"
              className="text-primary hover:underline"
              onClick={() => setFolder(crumbs.slice(0, i + 1).join('/'))}
            >
              {c}
            </button>
          </span>
        ))}
        {folder && (
          <Button type="button" size="sm" variant="ghost" className="ml-auto h-7" onClick={() => onPick(folder)}>
            Use this folder
          </Button>
        )}
      </div>
      <ul className="max-h-56 overflow-y-auto py-1">
        {error && <li className="px-3 py-2 text-xs text-destructive">{error}</li>}
        {!items && !error && (
          <li className="px-3 py-2">
            <Skeleton className="h-4 w-1/2" />
          </li>
        )}
        {items?.length === 0 && <li className="px-3 py-2 text-xs text-muted-foreground">This folder is empty.</li>}
        {items?.map((i) => (
          <li key={i.path}>
            <button
              type="button"
              onClick={() => (i.kind === 'folder' ? setFolder(i.path) : onPick(i.path))}
              onDoubleClick={() => i.kind === 'folder' && onPick(i.path)}
              className={cn(
                'flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm hover:bg-muted/60',
                path === i.path && 'bg-brand-muted/60 font-medium',
              )}
            >
              {i.kind === 'folder' ? (
                <Folder className="size-4 shrink-0 text-primary" aria-hidden />
              ) : (
                <File className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              )}
              <span className="min-w-0 flex-1 truncate">{i.name}</span>
              {i.kind === 'file' && <span className="text-xs text-muted-foreground">{formatBytes(i.size)}</span>}
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

function JobProgress({ initial, onShowArchived }: { initial: BlobArchiveJob; onShowArchived: () => void }) {
  const [job, setJob] = useState(initial)
  useEffect(() => {
    if (job.status !== 'running') return
    const timer = setTimeout(() => {
      getBlobArchiveJob(job.id)
        .then(setJob)
        .catch(() => {})
    }, 1500)
    return () => clearTimeout(timer)
  }, [job])

  const done = job.archived + job.failed
  const pct = job.total ? Math.round((done / job.total) * 100) : 100
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border/70 p-4" data-testid="blob-archive-job">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        {job.status === 'running' ? (
          <Loader2 className="size-4 animate-spin text-primary" aria-hidden />
        ) : job.failed ? (
          <CircleAlert className="size-4 text-destructive" aria-hidden />
        ) : (
          <CircleCheck className="size-4 text-success" aria-hidden />
        )}
        <span className="font-medium text-foreground">
          {job.status === 'running'
            ? `Archiving ${done} of ${job.total}…`
            : `${job.archived} of ${job.total} file(s) archived${job.failed ? `, ${job.failed} failed` : ''}`}
        </span>
        <span className="text-muted-foreground">
          to {job.account}/{job.container} · {formatBytes(job.bytes)}
        </span>
        {job.simulated && <SimulatedTag />}
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-muted">
        <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${pct}%` }} />
      </div>
      {job.errors.length > 0 && (
        <ul className="flex flex-col gap-1 text-xs text-destructive">
          {job.errors.map((e) => (
            <li key={e.file}>
              {e.file}: {e.message}
            </li>
          ))}
        </ul>
      )}
      {job.status !== 'running' && job.archived > 0 && (
        <div className="flex justify-end">
          <Button type="button" variant="outline" size="sm" onClick={onShowArchived}>
            See archived files
          </Button>
        </div>
      )}
    </div>
  )
}

/** Files RENORYS archived to blob storage, with a Rehydrate action. */
export function BlobArchivedFilesList() {
  const [files, setFiles] = useState<BlobArchivedFile[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)

  const load = (signal?: AbortSignal) =>
    listBlobArchivedFiles(signal)
      .then(setFiles)
      .catch((c) => !signal?.aborted && setError(message(c, "Couldn't load the archived files.")))

  useEffect(() => {
    if (!isApiConfigured) {
      setFiles([])
      return
    }
    const controller = new AbortController()
    void load(controller.signal)
    return () => controller.abort()
  }, [])

  const [held, setHeld] = useState<{ id: string; message: string } | null>(null)
  const rehydrate = async (id: string, confirm = false) => {
    setBusy(id)
    setError(null)
    try {
      const updated = await rehydrateBlobFile(id, confirm)
      setHeld(null)
      setFiles((list) => list?.map((f) => (f.id === id ? updated : f)) ?? null)
    } catch (c) {
      if (c instanceof ApiError && c.status === 423) setHeld({ id, message: c.message })
      else setError(message(c, "Couldn't bring the file back."))
    } finally {
      setBusy(null)
    }
  }

  if (!files && !error) return <Skeleton className="h-24 w-full" />
  return (
    <div className="flex flex-col gap-3" data-testid="blob-archived-files">
      {error && (
        <Alert variant="destructive" role="alert">
          <CircleAlert aria-hidden />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      {held && <PermissionsHold message={held.message} busy={busy === held.id} onConfirm={() => void rehydrate(held.id, true)} />}
      {files?.length === 0 && (
        <p className="rounded-lg border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">
          Nothing has been archived to blob storage yet.
        </p>
      )}
      {!!files?.length && (
        <div className="overflow-x-auto rounded-xl border border-border/70 bg-card">
          <table className="w-full text-sm">
            <thead className="border-b border-border/70 text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-4 py-2 font-medium">File</th>
                <th className="px-4 py-2 font-medium">Archived to</th>
                <th className="px-4 py-2 font-medium">Archived</th>
                <th className="px-4 py-2 font-medium">Status</th>
                <th className="px-4 py-2" />
              </tr>
            </thead>
            <tbody>
              {files.map((f) => (
                <tr key={f.id} className="border-b border-border/50 last:border-0">
                  <td className="px-4 py-2">
                    <div className="font-medium text-foreground">
                      {f.name}
                      {f.simulated && <SimulatedTag />}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {f.siteUrl.replace(/^https:\/\//, '')} · {f.library}
                      {f.folder ? `/${f.folder}` : ''} · {formatBytes(f.size)}
                    </div>
                  </td>
                  <td className="px-4 py-2 text-xs text-muted-foreground">
                    {f.account}/{f.container} ({f.tier})
                  </td>
                  <td className="px-4 py-2 text-xs text-muted-foreground">
                    {formatDateTime(f.archivedAt)}
                    <div>{f.archivedBy}</div>
                  </td>
                  <td className="px-4 py-2 text-xs">
                    {f.status === 'archived' ? (
                      <span className="text-primary">{f.simulated ? 'Archived (simulated)' : 'Archived (stub in SharePoint)'}</span>
                    ) : (
                      <span className="text-success">Rehydrated {formatDateTime(f.rehydratedAt)}</span>
                    )}
                  </td>
                  <td className="px-4 py-2 text-right">
                    {f.status === 'archived' && (
                      <Button size="sm" variant="outline" disabled={busy !== null} onClick={() => void rehydrate(f.id)}>
                        {busy === f.id ? (
                          <Loader2 className="animate-spin" aria-hidden />
                        ) : (
                          <RotateCcw aria-hidden />
                        )}
                        Rehydrate
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

/**
 * A file that would get wider access back in its folder is held. The message
 * says why; an Archive & Restore administrator may release it, undertaking to
 * re-apply its permissions (anyone else is told again that it's held).
 */
function PermissionsHold({ message: text, busy, onConfirm }: { message: string; busy: boolean; onConfirm: () => void }) {
  return (
    <Alert role="alert" data-testid="blob-permissions-hold">
      <CircleAlert aria-hidden />
      <AlertDescription className="flex flex-col gap-2">
        <span>{text}</span>
        <span>
          <Button size="sm" variant="outline" onClick={onConfirm} disabled={busy}>
            I’ll re-apply its permissions: bring it back
          </Button>
        </span>
      </AlertDescription>
    </Alert>
  )
}

/**
 * Where a stub's link lands (`/?view=blob-rehydrate&file=<id>`): what the file
 * is, and a button that brings it back to its SharePoint folder.
 */
export function BlobRehydratePage() {
  const [fileId] = useState(() =>
    typeof window === 'undefined' ? '' : (new URLSearchParams(window.location.search).get('file') ?? ''),
  )
  const [file, setFile] = useState<BlobArchivedFile | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!fileId || !isApiConfigured) {
      setError('This link doesn’t name an archived file.')
      return
    }
    const controller = new AbortController()
    getBlobArchivedFile(fileId, controller.signal)
      .then(setFile)
      .catch((c) => !controller.signal.aborted && setError(message(c, "Couldn't find the archived file.")))
    return () => controller.abort()
  }, [fileId])

  const [held, setHeld] = useState<string | null>(null)
  const rehydrate = async (confirm = false) => {
    setBusy(true)
    setError(null)
    try {
      setFile(await rehydrateBlobFile(fileId, confirm))
      setHeld(null)
    } catch (c) {
      if (c instanceof ApiError && c.status === 423) setHeld(c.message)
      else setError(message(c, "Couldn't bring the file back."))
    } finally {
      setBusy(false)
    }
  }

  const folderUrl = file
    ? `${file.siteUrl}/${encodeURIComponent(file.library === 'Documents' ? 'Shared Documents' : file.library)}${
        file.folder ? `/${file.folder.split('/').map(encodeURIComponent).join('/')}` : ''
      }`
    : ''

  return (
    <div className="flex flex-1 flex-col items-center px-6 py-10">
      <section
        aria-label="Rehydrate an archived file"
        className="flex w-full max-w-xl flex-col gap-4 rounded-xl border border-border/70 bg-card p-6 shadow-xs"
        data-testid="blob-rehydrate"
      >
        <div className="flex flex-col items-center gap-3 text-center">
          <BlobIllustration className="w-32" />
          <h1 className="text-xl font-semibold text-foreground">
            Archived file
            {file?.simulated && <SimulatedTag />}
          </h1>
          <p className="text-sm text-muted-foreground">
            This file was moved to Azure Blob storage by RENORYS Blob Archive. Bring it back to its SharePoint folder
            to open it.
          </p>
        </div>
        {error && (
          <Alert variant="destructive" role="alert">
            <CircleAlert aria-hidden />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        {held && <PermissionsHold message={held} busy={busy} onConfirm={() => void rehydrate(true)} />}
        {!file && !error && <Skeleton className="h-20 w-full" />}
        {file && (
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 rounded-lg bg-muted/40 p-4 text-sm">
            <dt className="text-muted-foreground">File</dt>
            <dd className="font-medium text-foreground">{file.name}</dd>
            <dt className="text-muted-foreground">Location</dt>
            <dd className="break-all text-foreground">
              {file.library}
              {file.folder ? `/${file.folder}` : ''}
            </dd>
            <dt className="text-muted-foreground">Size</dt>
            <dd className="text-foreground">{formatBytes(file.size)}</dd>
            <dt className="text-muted-foreground">Archived</dt>
            <dd className="text-foreground">
              {formatDateTime(file.archivedAt)} by {file.archivedBy}
            </dd>
          </dl>
        )}
        {file?.status === 'rehydrated' ? (
          <div className="flex flex-col items-center gap-3">
            <p className="flex items-center gap-2 text-sm font-medium text-success">
              <CircleCheck className="size-4" aria-hidden />
              The file is back in SharePoint.
            </p>
            <a href={folderUrl} target="_blank" rel="noreferrer" className={buttonVariants()}>
              Open the folder
            </a>
          </div>
        ) : (
          file && (
            <div className="flex justify-center">
              <Button onClick={() => void rehydrate()} disabled={busy} data-testid="blob-rehydrate-button">
                {busy ? <Loader2 className="animate-spin" aria-hidden /> : <RotateCcw aria-hidden />}
                Rehydrate file
              </Button>
            </div>
          )
        )}
      </section>
    </div>
  )
}

/** Marks a simulated (Demonstration Mode) Blob Archive job or file. */
function SimulatedTag() {
  return (
    <span
      data-testid="blob-simulated-badge"
      className="ml-1.5 rounded border border-warning/50 bg-warning-muted px-1 align-middle text-xs font-normal whitespace-nowrap text-warning-foreground"
    >
      Simulated
    </span>
  )
}
