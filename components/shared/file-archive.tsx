'use client'

import { useEffect, useMemo, useState } from 'react'
import { Archive, ChevronRight, CircleAlert, CircleCheck, File, Folder, Info, Loader2, RotateCcw } from 'lucide-react'

import { cn } from '@/lib/utils'
import {
  ApiError,
  createFileArchiveJob,
  getArchivedFiles,
  getFileArchiveJob,
  getLibraries,
  getLibraryChildren,
  previewFileArchive,
  reactivateFile,
} from '@/lib/api/client'
import type { ApiWorkspace, ArchivedFile, FileArchiveJob, FileArchivePreview, FileEntry, Library } from '@/lib/api/types'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'

/**
 * Microsoft 365 Archive for files (docs/specs/m365-file-archive), shared by
 * Polaris Modern and Classic: archive by rule (inactive files) or by picking
 * files and folders, follow the job, and reactivate archived files.
 *
 * Owners archive (FD1); owners and members reactivate (FD3). Files archived in
 * SharePoint itself show up here too (FD4).
 */

const isOwner = (w: ApiWorkspace) => w.role === 'Owner' || w.role === 'Secondary Owner'
const canReactivate = (w: ApiWorkspace) => isOwner(w) || w.role === 'Member'
const siteActive = (w: ApiWorkspace) => !w.archive || w.archive.state === 'Active'
/** Owners chose at creation (or later in Manage Workspace); null means it was never asked. */
const archivingOn = (w: ApiWorkspace) => w.fileArchiving !== false

export function formatBytes(n: number) {
  if (n < 1024) return `${n} B`
  const units = ['KB', 'MB', 'GB', 'TB']
  let v = n / 1024
  let i = 0
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024
    i++
  }
  return `${v < 10 ? v.toFixed(1) : Math.round(v)} ${units[i]}`
}

function formatDate(iso: string | null | undefined) {
  if (!iso) return '—'
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}

function message(cause: unknown, fallback: string) {
  return cause instanceof ApiError ? cause.message : fallback
}

const FILE_CONSEQUENCES = [
  "Archived files stay in their folders and in search, but can't be opened until they're reactivated.",
  'Some apps (Word and PowerPoint for the web, mobile apps, the Mac sync client) may show errors for archived files.',
  'Retention policies and eDiscovery still cover them.',
  'Reactivation is usually immediate for about a week, and can take up to 24 hours after that.',
  "Archived storage is billed by Microsoft only beyond your organisation's storage quota.",
]

const selectClass =
  'h-10 w-full rounded-lg border border-input bg-card px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50'

function Problem({ children }: { children: React.ReactNode }) {
  return (
    <p role="alert" className="flex gap-2 rounded-md border border-destructive/20 bg-destructive/5 px-3 py-2 text-xs text-destructive">
      <CircleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
      <span>{children}</span>
    </p>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5 text-sm font-medium text-foreground">
      {label}
      {children}
    </label>
  )
}

/** The libraries of a workspace, loaded when it's chosen. */
function useLibraries(workspaceId: string) {
  const [libraries, setLibraries] = useState<Library[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    if (!workspaceId) return
    const controller = new AbortController()
    setLibraries(null)
    setError(null)
    getLibraries(workspaceId, controller.signal)
      .then((libs) => setLibraries(libs.filter((l) => l.name.toLowerCase() !== 'site assets')))
      .catch((c) => !controller.signal.aborted && setError(message(c, "Couldn't load the libraries.")))
    return () => controller.abort()
  }, [workspaceId])
  return { libraries, error }
}

/** A library folder browser: breadcrumbs, folders to open, optional checkboxes. */
function FolderBrowser({
  workspaceId,
  driveId,
  folder,
  onFolder,
  selected,
  onToggle,
}: {
  workspaceId: string
  driveId: string
  folder: string
  onFolder: (folder: string) => void
  selected?: Map<string, FileEntry>
  onToggle?: (entry: FileEntry) => void
}) {
  const [entries, setEntries] = useState<FileEntry[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    setEntries(null)
    setError(null)
    getLibraryChildren(workspaceId, driveId, folder, controller.signal)
      .then(setEntries)
      .catch((c) => !controller.signal.aborted && setError(message(c, "Couldn't load this folder.")))
    return () => controller.abort()
  }, [workspaceId, driveId, folder])

  const crumbs = folder ? folder.split('/') : []
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-border bg-card" data-testid="folder-browser">
      <nav aria-label="Folder" className="flex flex-wrap items-center gap-1 border-b border-border px-3 py-2 text-xs">
        <button type="button" className="font-medium text-primary hover:underline" onClick={() => onFolder('')}>
          Library root
        </button>
        {crumbs.map((c, i) => (
          <span key={i} className="flex items-center gap-1">
            <ChevronRight className="size-3.5 text-muted-foreground" aria-hidden />
            <button
              type="button"
              className="font-medium text-primary hover:underline"
              onClick={() => onFolder(crumbs.slice(0, i + 1).join('/'))}
            >
              {c}
            </button>
          </span>
        ))}
      </nav>
      {error && <div className="px-3 pb-2"><Problem>{error}</Problem></div>}
      {!entries && !error && <div className="px-3 pb-3"><Skeleton className="h-16 w-full" /></div>}
      {entries && entries.length === 0 && <p className="px-3 pb-3 text-xs text-muted-foreground">This folder is empty.</p>}
      {entries && entries.length > 0 && (
        <ul className="max-h-72 overflow-y-auto pb-1">
          {entries.map((e) => {
            const archived = Boolean(e.archiveStatus)
            return (
              <li key={e.itemId} className="flex items-center gap-2.5 px-3 py-1.5 text-sm hover:bg-muted/40">
                {onToggle && (
                  <Checkbox
                    aria-label={`Select ${e.name}`}
                    checked={selected?.has(e.itemId) ?? false}
                    disabled={archived}
                    onCheckedChange={() => onToggle(e)}
                  />
                )}
                {e.isFolder ? (
                  <button
                    type="button"
                    onClick={() => onFolder(e.path.replace(/^\//, ''))}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left font-medium text-foreground hover:text-primary"
                  >
                    <Folder className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                    <span className="truncate">{e.name}</span>
                  </button>
                ) : (
                  <span className="flex min-w-0 flex-1 items-center gap-2">
                    <File className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                    <span className="truncate text-foreground">{e.name}</span>
                  </span>
                )}
                {!e.isFolder && (
                  <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                    {archived ? <span className="font-medium">Archived</span> : `${formatBytes(e.size)} · ${formatDate(e.modified)}`}
                  </span>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

/** Follows a job until it finishes, then shows every file's outcome. */
export function FileArchiveJobProgress({ jobId }: { jobId: string }) {
  const [job, setJob] = useState<FileArchiveJob | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    let stop = false
    let timer: ReturnType<typeof setTimeout>
    const tick = () =>
      getFileArchiveJob(jobId)
        .then((j) => {
          if (stop) return
          setJob(j)
          if (j.status === 'Queued' || j.status === 'Running') timer = setTimeout(tick, 1500)
        })
        .catch((c) => !stop && setError(message(c, "Couldn't load the job.")))
    tick()
    return () => {
      stop = true
      clearTimeout(timer)
    }
  }, [jobId])

  if (error) return <Problem>{error}</Problem>
  if (!job) return <Skeleton className="h-20 w-full" />
  const open = job.status === 'Queued' || job.status === 'Running'
  const t = job.totals
  return (
    <section data-testid="file-archive-job" className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4">
      <div className="flex items-center gap-2 text-sm font-medium text-foreground">
        {open ? (
          <Loader2 className="size-4 animate-spin text-primary" aria-hidden />
        ) : job.status === 'Completed' ? (
          <CircleCheck className="size-4 text-success" aria-hidden />
        ) : (
          <CircleAlert className="size-4 text-destructive" aria-hidden />
        )}
        {job.status}
        <span className="font-normal text-muted-foreground">
          · {t.archived} of {t.files - t.skipped} archived ({formatBytes(t.bytesArchived)}), {t.skipped} skipped, {t.failed} failed
        </span>
      </div>
      {job.error && <Problem>{job.error}</Problem>}
      {job.items && job.items.length > 0 && (
        <ul className="max-h-60 overflow-y-auto text-xs">
          {job.items.map((i) => (
            <li key={i.itemId} className="flex gap-2 border-t border-border/60 py-1.5 first:border-t-0">
              <span className={cn('w-20 shrink-0 font-medium', i.status === 'Failed' && 'text-destructive', i.status === 'Archived' && 'text-success')}>
                {i.status}
              </span>
              <span className="min-w-0 flex-1 truncate text-foreground" title={i.path}>{i.path}</span>
              {i.detail && <span className="max-w-[45%] truncate text-muted-foreground" title={i.detail}>{i.detail}</span>}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

/** Archive files: choose a workspace and library, then by rule or by picking files. */
export function FileArchiveForm({ workspaces, loading }: { workspaces: ApiWorkspace[]; loading: boolean }) {
  const owned = useMemo(() => workspaces.filter((w) => isOwner(w) && w.siteUrl && siteActive(w)), [workspaces])
  const choices = useMemo(
    () => owned.filter(archivingOn).sort((a, b) => a.displayName.localeCompare(b.displayName)),
    [owned],
  )
  const turnedOff = owned.length - choices.length
  const [workspaceId, setWorkspaceId] = useState('')
  const { libraries, error: libraryError } = useLibraries(workspaceId)
  const [driveId, setDriveId] = useState('')
  const [mode, setMode] = useState<'inactive' | 'selection'>('inactive')
  const [folder, setFolder] = useState('')
  const [days, setDays] = useState(365)
  const [preview, setPreview] = useState<FileArchivePreview | null>(null)
  const [selected, setSelected] = useState<Map<string, FileEntry>>(new Map())
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [jobId, setJobId] = useState<string | null>(null)

  useEffect(() => {
    if (libraries && libraries.length && !libraries.some((l) => l.id === driveId)) setDriveId(libraries[0].id)
  }, [libraries, driveId])
  // Anything that changes what would be archived invalidates the preview and selection.
  useEffect(() => {
    setPreview(null)
    setError(null)
  }, [workspaceId, driveId, folder, days, mode])
  useEffect(() => setSelected(new Map()), [workspaceId, driveId, folder, mode])

  if (loading) return <Skeleton className="h-40 w-full" />
  if (choices.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        {turnedOff > 0
          ? 'File archiving is turned off for every workspace you own. An owner can turn it on in Manage Workspace.'
          : 'You don’t own any workspace whose files could be archived.'}
      </p>
    )
  }

  async function runPreview() {
    setBusy(true)
    setError(null)
    try {
      setPreview(await previewFileArchive(workspaceId, { driveId, folder, olderThanDays: days }))
    } catch (c) {
      setError(message(c, "Couldn't preview."))
    } finally {
      setBusy(false)
    }
  }

  async function start() {
    setBusy(true)
    setError(null)
    try {
      const job = await createFileArchiveJob(workspaceId, {
        kind: mode,
        driveId,
        folder,
        reason: reason.trim() || undefined,
        ...(mode === 'inactive'
          ? { olderThanDays: days }
          : { selection: [...selected.values()].map((e) => ({ itemId: e.itemId, path: e.path, isFolder: e.isFolder })) }),
      })
      setJobId(job.id)
    } catch (c) {
      setError(message(c, "Couldn't start archiving."))
    } finally {
      setBusy(false)
    }
  }

  if (jobId) {
    return (
      <div className="flex flex-col gap-3">
        <FileArchiveJobProgress jobId={jobId} />
        <div>
          <Button variant="outline" onClick={() => { setJobId(null); setPreview(null); setSelected(new Map()); setReason('') }}>
            Archive more files
          </Button>
        </div>
      </div>
    )
  }

  const ready = Boolean(workspaceId && driveId)
  const canStart = mode === 'inactive' ? Boolean(preview && preview.files > 0) : selected.size > 0

  return (
    <div className="flex flex-col gap-4" data-testid="file-archive-form">
      <div className="grid gap-3 md:grid-cols-2">
        <Field label="Workspace">
          <select data-testid="file-archive-workspace" className={selectClass} value={workspaceId} onChange={(e) => { setWorkspaceId(e.target.value); setDriveId(''); setFolder('') }}>
            <option value="">Choose one of your workspaces…</option>
            {choices.map((w) => (
              <option key={w.id} value={w.id}>{w.displayName}</option>
            ))}
          </select>
          {turnedOff > 0 && (
            <span className="text-xs text-muted-foreground" data-testid="file-archive-turned-off">
              {turnedOff} of your workspaces {turnedOff === 1 ? 'has' : 'have'} file archiving turned off, so{' '}
              {turnedOff === 1 ? 'it isn’t' : 'they aren’t'} listed. Change it in Manage Workspace.
            </span>
          )}
        </Field>
        <Field label="Library">
          <select className={selectClass} value={driveId} disabled={!libraries} onChange={(e) => { setDriveId(e.target.value); setFolder('') }}>
            {!libraries && <option value="">{workspaceId ? 'Loading…' : 'Choose a workspace first'}</option>}
            {libraries?.map((l) => (
              <option key={l.id} value={l.id}>{l.name}</option>
            ))}
          </select>
        </Field>
      </div>
      {libraryError && <Problem>{libraryError}</Problem>}

      {ready && (
        <>
          {/* Two real choices: the one not selected must not look disabled. */}
          <ToggleGroup
            variant="outline"
            value={[mode]}
            onValueChange={(v: string[]) => v[0] && setMode(v[0] as typeof mode)}
            aria-label="How to choose files"
            className="flex w-full gap-2"
          >
            {(
              [
                ['inactive', 'Inactive files', 'Everything not changed for a while'],
                ['selection', 'Choose files', 'Tick the files and folders to archive'],
              ] as const
            ).map(([value, label, hint]) => (
              <ToggleGroupItem
                key={value}
                value={value}
                data-testid={`file-archive-mode-${value}`}
                className={cn(
                  'h-auto flex-1 flex-col items-start gap-0.5 rounded-lg border px-3 py-2 text-left whitespace-normal',
                  mode === value ? 'border-primary bg-brand-muted/50 text-foreground' : 'border-border bg-card text-foreground',
                )}
              >
                <span className="font-medium">{label}</span>
                <span className="text-xs font-normal text-muted-foreground">{hint}</span>
              </ToggleGroupItem>
            ))}
          </ToggleGroup>

          {mode === 'inactive' ? (
            <div className="flex flex-col gap-3">
              <p className="text-xs text-muted-foreground">
                Folder: <span className="font-medium text-foreground">{folder ? `/${folder}` : 'whole library'}</span> — open a folder below to narrow it.
                {' '}To pick specific files or folders instead, use{' '}
                <button
                  type="button"
                  onClick={() => setMode('selection')}
                  className="font-medium text-primary hover:underline"
                  data-testid="file-archive-switch-to-selection"
                >
                  Choose files
                </button>
                .
              </p>
              <FolderBrowser workspaceId={workspaceId} driveId={driveId} folder={folder} onFolder={setFolder} />
              <div className="flex flex-wrap items-end gap-3">
                <Field label="Not modified for">
                  <select data-testid="file-archive-days" className={cn(selectClass, 'w-48')} value={days} onChange={(e) => setDays(Number(e.target.value))}>
                    {[90, 180, 365, 730, 1095].map((d) => (
                      <option key={d} value={d}>{d >= 365 ? `${d / 365} year${d === 365 ? '' : 's'}` : `${d} days`}</option>
                    ))}
                  </select>
                </Field>
                <Button variant="outline" onClick={runPreview} disabled={busy}>
                  {busy && !preview ? 'Checking…' : 'Preview'}
                </Button>
              </div>
              {preview && (
                <div className="flex flex-col gap-2 rounded-lg border border-border bg-muted/30 p-3 text-sm" data-testid="file-archive-preview">
                  <p className="font-medium text-foreground">
                    {preview.files} {preview.files === 1 ? 'file' : 'files'} to archive ({formatBytes(preview.bytes)})
                    {preview.skipped.length > 0 && `, ${preview.skipped.length} skipped`}
                  </p>
                  {preview.sample.length > 0 && (
                    <ul className="max-h-40 overflow-y-auto text-xs text-muted-foreground">
                      {preview.sample.map((f) => (
                        <li key={f.itemId} className="truncate">{f.path} · {formatDate(f.modified)}</li>
                      ))}
                      {preview.files > preview.sample.length && <li>…and {preview.files - preview.sample.length} more</li>}
                    </ul>
                  )}
                  {preview.skipped.length > 0 && (
                    <ul className="text-xs text-muted-foreground">
                      {preview.skipped.slice(0, 10).map((s) => (
                        <li key={s.file.itemId} className="truncate">Skipped {s.file.path}: {s.reason}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              <FolderBrowser
                workspaceId={workspaceId}
                driveId={driveId}
                folder={folder}
                onFolder={setFolder}
                selected={selected}
                onToggle={(e) =>
                  setSelected((prev) => {
                    const next = new Map(prev)
                    if (!next.delete(e.itemId)) next.set(e.itemId, e)
                    return next
                  })
                }
              />
              <p className="text-xs text-muted-foreground">
                {selected.size} selected. A folder means every file in it. Choose within one folder; opening another clears the selection.
              </p>
            </div>
          )}

          <ul className="flex flex-col gap-1.5 rounded-lg border border-border bg-muted/40 p-3 text-xs text-foreground">
            {FILE_CONSEQUENCES.map((line) => (
              <li key={line} className="flex gap-2">
                <Info className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                <span>{line}</span>
              </li>
            ))}
          </ul>
          <Field label="Reason (recorded in the audit log)">
            <Textarea value={reason} onChange={(e) => setReason(e.target.value)} maxLength={1000} placeholder="Optional" disabled={busy} />
          </Field>
          {error && <Problem>{error}</Problem>}
          <div>
            <Button variant="destructive" onClick={start} disabled={busy || !canStart}>
              <Archive className="size-4" />
              {mode === 'inactive'
                ? preview ? `Archive ${preview.files} ${preview.files === 1 ? 'file' : 'files'}` : 'Preview first'
                : `Archive ${selected.size || ''} selected`.replace('  ', ' ')}
            </Button>
          </div>
        </>
      )}
    </div>
  )
}

/** A workspace's archived files, with Reactivate for its owners and members. */
export function ArchivedFilesList({ workspaces, loading }: { workspaces: ApiWorkspace[]; loading: boolean }) {
  const choices = useMemo(
    () => workspaces.filter((w) => w.role && w.siteUrl && siteActive(w)).sort((a, b) => a.displayName.localeCompare(b.displayName)),
    [workspaces],
  )
  const [workspaceId, setWorkspaceId] = useState('')
  const [files, setFiles] = useState<ArchivedFile[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [done, setDone] = useState<Record<string, string>>({})
  const workspace = choices.find((w) => w.id === workspaceId)

  useEffect(() => {
    if (!workspaceId) return
    const controller = new AbortController()
    setFiles(null)
    setError(null)
    setDone({})
    getArchivedFiles(workspaceId, controller.signal)
      .then(setFiles)
      .catch((c) => !controller.signal.aborted && setError(message(c, "Couldn't load the archived files.")))
    return () => controller.abort()
  }, [workspaceId])

  async function reactivate(f: ArchivedFile) {
    setBusy(f.itemId)
    try {
      const r = await reactivateFile(workspaceId, f.driveId, f.itemId)
      setDone((d) => ({ ...d, [f.itemId]: r.result === 'active' ? 'Back now' : 'Reactivating (up to 24 hours)' }))
    } catch (c) {
      setDone((d) => ({ ...d, [f.itemId]: message(c, "Couldn't reactivate.") }))
    } finally {
      setBusy(null)
    }
  }

  if (loading) return <Skeleton className="h-24 w-full" />
  return (
    <div className="flex flex-col gap-3" data-testid="archived-files">
      <Field label="Workspace">
        <select data-testid="archived-files-workspace" className={cn(selectClass, 'max-w-md')} value={workspaceId} onChange={(e) => setWorkspaceId(e.target.value)}>
          <option value="">Choose a workspace…</option>
          {choices.map((w) => (
            <option key={w.id} value={w.id}>{w.displayName}</option>
          ))}
        </select>
      </Field>
      {error && <Problem>{error}</Problem>}
      {workspaceId && !files && !error && <Skeleton className="h-16 w-full" />}
      {files && files.length === 0 && <p className="text-sm text-muted-foreground">No archived files in this workspace.</p>}
      {files && files.length > 0 && (
        <div className="overflow-x-auto rounded-xl border border-border/70 bg-card">
          <table className="w-full text-left text-[13px]">
            <thead className="bg-muted/50 text-xs text-muted-foreground">
              <tr>
                <th className="px-4 py-2 font-medium">File</th>
                <th className="hidden px-3 py-2 font-medium md:table-cell">Library</th>
                <th className="px-3 py-2 font-medium">Size</th>
                <th className="px-4 py-2" />
              </tr>
            </thead>
            <tbody>
              {files.map((f) => (
                <tr key={f.itemId} className="border-t border-border/70">
                  <td className="max-w-md px-4 py-2.5">
                    <span className="block truncate font-medium text-foreground">{f.name}</span>
                    <span className="block truncate text-xs text-muted-foreground">{f.path}</span>
                  </td>
                  <td className="hidden px-3 py-2.5 md:table-cell">{f.library}</td>
                  <td className="px-3 py-2.5 tabular-nums">{formatBytes(f.size)}</td>
                  <td className="px-4 py-2.5 text-right">
                    {done[f.itemId] ? (
                      <span className="text-xs text-muted-foreground">{done[f.itemId]}</span>
                    ) : (
                      workspace && canReactivate(workspace) && (
                        <Button size="sm" variant="outline" onClick={() => reactivate(f)} disabled={busy === f.itemId}>
                          <RotateCcw className="size-4" />
                          {busy === f.itemId ? 'Reactivating…' : 'Reactivate'}
                        </Button>
                      )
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
