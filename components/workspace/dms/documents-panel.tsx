'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  ChevronRight,
  Download,
  Eye,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  Folder,
  FolderOpen,
  Lock,
  MoreHorizontal,
  PenLine,
  Plus,
  Presentation,
  ShieldCheck,
} from 'lucide-react'

import { cn } from '@/lib/utils'
import { useCurrentUser } from '@/hooks/use-current-user'
import {
  directorySearchNote,
  mergePeople,
  rememberedPerson,
  useDirectorySearch,
} from '@/hooks/use-directory-search'
import {
  ApiError,
  createDmsItem,
  deleteDmsItem,
  dmsAction,
  getDmsStructure,
  getUsers,
  listDmsItems,
  removeDmsRecord,
  updateDmsItem,
  type DmsAction,
} from '@/lib/api/client'
import type { ApiWorkspace, DmsItem, DmsStructure, Principal } from '@/lib/api/types'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import { ToneBadge, type Tone } from '@/components/shared/status'
import { DocumentViewer, officeLinks } from '@/components/workspace/dms/document-viewer'

/**
 * A DMS workspace's document libraries (services/api/app/services/dms_service.py):
 * Project Documents (create, edit, approve) and Published Documents (approved
 * copies). Everything the user can do is decided by the service; this panel
 * only shows what the service says is allowed and calls it.
 *
 * Templates and Document Set default content are the files in
 * public/dms-templates/, named as the content types use them.
 */

const STATUS_TONE: Record<string, Tone> = {
  Draft: 'neutral',
  'Pending Approval': 'warning',
  Approved: 'success',
  Published: 'success',
  Rejected: 'danger',
}

const templateUrl = (name: string) => `/dms-templates/${encodeURIComponent(name)}`

function formatDate(iso: string | null | undefined) {
  if (!iso) return '—'
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}

function ItemIcon({ item }: { item: DmsItem }) {
  const Icon =
    item.kind === 'folder'
      ? Folder
      : item.kind === 'document_set'
        ? FolderOpen
        : item.fileType === 'xlsx'
          ? FileSpreadsheet
          : item.fileType === 'pptx'
            ? Presentation
            : FileText
  return (
    <Icon
      className={cn(
        'size-4 shrink-0',
        item.kind === 'file' ? 'text-primary' : 'text-warning-foreground',
      )}
      aria-hidden
    />
  )
}

export function DocumentsPanel({ workspace }: { workspace: ApiWorkspace }) {
  const [structure, setStructure] = useState<DmsStructure | null>(null)
  const [library, setLibrary] = useState('Project Documents')
  const [view, setView] = useState('All Documents')
  const [trail, setTrail] = useState<DmsItem[]>([])
  const [items, setItems] = useState<DmsItem[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [people, setPeople] = useState<Principal[]>([])
  const [selected, setSelected] = useState<DmsItem | null>(null)
  const [creating, setCreating] = useState<string | null>(null)
  const [deciding, setDeciding] = useState<{ item: DmsItem; action: 'submit' | 'approve' | 'reject' } | null>(null)
  const [recordFor, setRecordFor] = useState<DmsItem | null>(null)
  const [viewing, setViewing] = useState<DmsItem | null>(null)
  const [convertFor, setConvertFor] = useState<DmsItem | null>(null)
  const [editing, setEditing] = useState<DmsItem | null>(null)
  const [flash, setFlash] = useState<string | null>(null)
  const { user: me } = useCurrentUser()

  const parent = trail.at(-1) ?? null
  const nameOf = useCallback(
    (upn: string | null | undefined) =>
      !upn ? '—' : (people.find((p) => p.upn.toLowerCase() === upn.toLowerCase())?.displayName ?? upn),
    [people],
  )

  useEffect(() => {
    getDmsStructure(workspace.id).then(setStructure).catch((e) => setError(String(e?.message ?? e)))
    getUsers().then(setPeople).catch(() => undefined)
  }, [workspace.id])

  const load = useCallback(() => {
    setItems(null)
    listDmsItems(workspace.id, library, view, parent?.id ?? null)
      .then(setItems)
      .catch((e) => setError(e instanceof ApiError ? e.message : String(e)))
  }, [workspace.id, library, view, parent?.id])

  useEffect(load, [load])

  const run = async (work: () => Promise<unknown>, done?: string): Promise<boolean> => {
    setError(null)
    try {
      await work()
      if (done) setFlash(done)
      load()
      return true
    } catch (e) {
      setError(e instanceof ApiError ? e.message : String(e))
      return false
    }
  }

  const act = (item: DmsItem, action: DmsAction, comment?: string, done?: string) =>
    run(async () => {
      const updated = await dmsAction(workspace.id, item.id, action, comment)
      if (selected?.id === item.id) setSelected(updated)
    }, done)

  const open = async (item: DmsItem) => {
    if (item.kind !== 'file') {
      setView('All Documents')
      setTrail((t) => [...t, item])
      return
    }
    try {
      setSelected(await dmsAction(workspace.id, item.id, 'open'))
    } catch {
      setSelected(item)
    }
  }

  const views = useMemo(
    () => (library === 'Published Documents' ? ['All Documents', 'Recently Viewed'] : (structure?.views ?? [])),
    [library, structure],
  )

  if (!structure) {
    return error ? (
      <Alert variant="destructive">
        <AlertDescription>{error}</AlertDescription>
      </Alert>
    ) : (
      <Skeleton className="h-40 w-full" />
    )
  }

  const canCreate = structure.canEdit && library === 'Project Documents' && view === 'All Documents'
  // Folders and document sets can't be created inside a document set.
  const menu = parent?.kind === 'document_set'
    ? structure.newMenu.filter((t) => t !== 'Folder' && t !== 'Deal Document Set')
    : structure.newMenu

  return (
    <div className="flex flex-col gap-3" data-testid="dms-documents">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex rounded-lg border border-border/70 bg-muted/40 p-0.5" aria-label="Library">
          {structure.libraries.map((lib) => (
            <button
              key={lib}
              type="button"
              aria-pressed={library === lib}
              onClick={() => {
                setLibrary(lib)
                setView('All Documents')
                setTrail([])
              }}
              className={cn(
                'rounded-md px-3 py-1.5 text-sm font-medium transition-colors',
                library === lib ? 'bg-card text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {lib}
            </button>
          ))}
        </div>
        {canCreate && (
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button size="sm" className="ml-auto" data-testid="dms-create" />}>
              <Plus data-icon="inline-start" />
              Create or upload
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {menu.map((type) => (
                <DropdownMenuItem key={type} onClick={() => setCreating(type)}>
                  {type}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>

      <div className="flex flex-wrap gap-1.5" aria-label="Views">
        {views.map((v) => (
          <button
            key={v}
            type="button"
            aria-pressed={view === v}
            onClick={() => {
              setView(v)
              setTrail([])
            }}
            className={cn(
              'rounded-full border px-3 py-1 text-xs font-medium transition-colors',
              view === v
                ? 'border-primary/40 bg-brand-muted text-primary'
                : 'border-border/70 text-muted-foreground hover:text-foreground',
            )}
          >
            {v}
          </button>
        ))}
      </div>

      {view === 'All Documents' && (
        <nav aria-label="Folder" className="flex flex-wrap items-center gap-1 text-sm">
          <button type="button" className="font-medium text-primary hover:underline" onClick={() => setTrail([])}>
            {library}
          </button>
          {trail.map((t, i) => (
            <span key={t.id} className="flex items-center gap-1">
              <ChevronRight className="size-3.5 text-muted-foreground" aria-hidden />
              <button
                type="button"
                className="font-medium text-primary hover:underline"
                onClick={() => setTrail((x) => x.slice(0, i + 1))}
              >
                {t.name}
              </button>
            </span>
          ))}
        </nav>
      )}

      {parent?.kind === 'document_set' && view === 'All Documents' && (
        <section
          aria-label="Deal metadata"
          className="rounded-xl border border-border/70 bg-muted/30 px-4 py-3 text-sm"
        >
          <p className="mb-2 text-xs font-medium text-muted-foreground">
            Deal Document Set · metadata shared by its documents
          </p>
          <dl className="grid gap-x-6 gap-y-1 sm:grid-cols-2 lg:grid-cols-4">
            {structure.dealFields.map((f) => (
              <div key={f} className="flex min-w-0 flex-col">
                <dt className="text-xs text-muted-foreground">{f}</dt>
                <dd className="truncate text-foreground">
                  {f === 'Deal Owner' ? nameOf(parent.deal[f]) : (parent.deal[f] || '—')}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      {flash && (
        <Alert>
          <ShieldCheck aria-hidden />
          <AlertDescription className="flex items-center justify-between gap-3">
            {flash}
            <Button size="xs" variant="ghost" onClick={() => setFlash(null)}>
              Dismiss
            </Button>
          </AlertDescription>
        </Alert>
      )}
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <div className="relative overflow-x-auto rounded-xl border border-border/70 bg-card">
        <table className="w-full min-w-[46rem] text-left text-[13px]">
          <thead className="bg-muted/50 text-xs text-muted-foreground">
            <tr>
              <th className="px-4 py-2 font-medium">Name</th>
              <th className="px-3 py-2 font-medium">Document Status</th>
              <th className="px-3 py-2 font-medium">Assigned To</th>
              <th className="hidden px-3 py-2 font-medium lg:table-cell">Approver</th>
              <th className="hidden px-3 py-2 font-medium xl:table-cell">Classification</th>
              <th className="px-3 py-2 font-medium">Modified</th>
              <th className="px-3 py-2">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {items === null && (
              <tr>
                <td colSpan={7} className="px-4 py-3">
                  <Skeleton className="h-8 w-full" />
                </td>
              </tr>
            )}
            {items?.length === 0 && (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-sm text-muted-foreground">
                  {library === 'Published Documents'
                    ? 'Nothing published yet. Approved Project Proposals appear here.'
                    : 'No documents in this view.'}
                </td>
              </tr>
            )}
            {items?.map((item) => (
              <tr key={item.id} className="border-t border-border/70 hover:bg-muted/30" data-testid="dms-row">
                <td className="px-4 py-2.5">
                  <div className="flex min-w-0 items-center gap-2">
                    <ItemIcon item={item} />
                    <button
                      type="button"
                      onClick={() => open(item)}
                      className="truncate font-medium text-foreground hover:text-primary hover:underline"
                    >
                      {item.name}
                    </button>
                    {item.record.isRecord && (
                      <ToneBadge tone="governance">
                        <Lock className="size-3" aria-hidden /> {/* design-ok: badge glyph */}
                        Record
                      </ToneBadge>
                    )}
                    {item.checkedOutBy && (
                      <span className="text-xs text-muted-foreground" title={`Checked out to ${item.checkedOutBy}`}>
                        · checked out
                      </span>
                    )}
                  </div>
                  <span className="pl-6 text-xs text-muted-foreground">{item.contentType}</span>
                </td>
                <td className="px-3 py-2.5">
                  {item.status ? <ToneBadge tone={STATUS_TONE[item.status] ?? 'neutral'}>{item.status}</ToneBadge> : '—'}
                </td>
                <td className="px-3 py-2.5">{nameOf(item.assignedTo)}</td>
                <td className="hidden px-3 py-2.5 lg:table-cell">{nameOf(item.approver)}</td>
                <td className="hidden px-3 py-2.5 xl:table-cell">{item.classification ?? '—'}</td>
                <td className="px-3 py-2.5 whitespace-nowrap text-muted-foreground">{formatDate(item.modifiedAt)}</td>
                <td className="px-3 py-2.5 text-right">
                  <ItemActions
                    item={item}
                    structure={structure}
                    onDetails={() => open(item)}
                    onEdit={() => setEditing(item)}
                    onAction={(action) => act(item, action)}
                    onDecide={(action) => setDeciding({ item, action })}
                    onRecord={() => setRecordFor(item)}
                    onView={() => setViewing(item)}
                    onConvert={() => setConvertFor(item)}
                    onRemoveRecord={() =>
                      run(() => removeDmsRecord(workspace.id, item.id), `Record status removed from ${item.name}.`)
                    }
                    onDelete={() => run(() => deleteDmsItem(workspace.id, item.id), `${item.name} deleted.`)}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {selected && (
        <ItemDetails
          item={selected}
          structure={structure}
          nameOf={nameOf}
          error={error}
          onClose={() => setSelected(null)}
          onEdit={() => setEditing(selected)}
          onAction={(action) => act(selected, action)}
          onDecide={(action) => setDeciding({ item: selected, action })}
          onRecord={() => setRecordFor(selected)}
          onView={() => setViewing(selected)}
          onConvert={() => setConvertFor(selected)}
          onRemoveRecord={() =>
            run(async () => setSelected(await removeDmsRecord(workspace.id, selected.id)), 'Record status removed.')
          }
        />
      )}

      {creating && (
        <CreateDialog
          type={creating}
          structure={structure}
          workspace={workspace}
          people={people}
          inSet={parent?.kind === 'document_set'}
          onClose={() => setCreating(null)}
          onCreate={(body) =>
            run(async () => {
              await createDmsItem(workspace.id, { ...body, library, parentId: parent?.id ?? null })
              setCreating(null)
            }, creating === 'Deal Document Set'
              ? `Deal Document Set created with ${structure.dealSetDefaultContent.join(', ')}.`
              : undefined)
          }
        />
      )}

      {editing && (
        <EditDialog
          error={error}
          item={editing}
          structure={structure}
          people={people}
          onClose={() => setEditing(null)}
          onSave={(fields) =>
            run(async () => {
              const updated = await updateDmsItem(workspace.id, editing.id, fields)
              if (selected?.id === updated.id) setSelected(updated)
              setEditing(null)
            }, `${editing.name} updated.`)
          }
        />
      )}

      {deciding && (
        <DecisionDialog
          item={deciding.item}
          action={deciding.action}
          approverName={nameOf(deciding.item.approver)}
          me={me?.upn ?? null}
          error={error}
          onEdit={() => {
            setEditing(deciding.item)
            setDeciding(null)
          }}
          onClose={() => {
            setDeciding(null)
            setError(null)
          }}
          onConfirm={(comment) =>
            act(
              deciding.item,
              deciding.action,
              comment,
              deciding.action === 'approve'
                ? `${deciding.item.name} approved and published to Published Documents. Its owner has been notified.`
                : deciding.action === 'reject'
                  ? `${deciding.item.name} rejected. Its owner has been notified with your comments.`
                  : `${deciding.item.name} submitted to ${nameOf(deciding.item.approver)} for approval.`,
            ).then((ok) => ok && setDeciding(null))
          }
        />
      )}

      {viewing && <DocumentViewer workspaceId={workspace.id} item={viewing} onClose={() => setViewing(null)} />}

      {convertFor && (
        <Dialog open onOpenChange={(o) => !o && setConvertFor(null)}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Convert to record</DialogTitle>
              <DialogDescription>
                Converts the document to PDF, publishes it to Published Documents and declares the PDF a record.
              </DialogDescription>
            </DialogHeader>
            <p className="text-sm text-foreground">
              <b>{convertFor.name.replace(/\.[^.]+$/, '')}.pdf</b> will be locked: it can&apos;t be edited or deleted.
              The original stays in Project Documents.
            </p>
            <DialogFooter>
              <Button variant="outline" onClick={() => setConvertFor(null)}>
                Cancel
              </Button>
              <Button
                data-testid="dms-confirm-convert"
                onClick={() =>
                  run(async () => {
                    await dmsAction(workspace.id, convertFor.id, 'convert')
                    if (selected?.id === convertFor.id) setSelected(null)
                  }, `${convertFor.name} converted to PDF and published to Published Documents as a record.`).then(
                    () => setConvertFor(null),
                  )
                }
              >
                <FileCheck2 data-icon="inline-start" />
                Convert to record
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {recordFor && (
        <Dialog open onOpenChange={(o) => !o && setRecordFor(null)}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Make document a record</DialogTitle>
              <DialogDescription>{structure.recordDescription}</DialogDescription>
            </DialogHeader>
            <p className="text-sm text-foreground">
              <b>{recordFor.name}</b> will be locked: it can&apos;t be edited, checked out or deleted. Only a workspace
              owner or a governance admin can remove record status.
            </p>
            <DialogFooter>
              <Button variant="outline" onClick={() => setRecordFor(null)}>
                Cancel
              </Button>
              <Button
                data-testid="dms-confirm-record"
                onClick={() =>
                  act(recordFor, 'record', undefined, `${recordFor.name} is now a record.`).then(() =>
                    setRecordFor(null),
                  )
                }
              >
                <Lock data-icon="inline-start" />
                Make record
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  )
}

function ItemActions({
  item,
  structure,
  onDetails,
  onEdit,
  onAction,
  onDecide,
  onRecord,
  onView,
  onConvert,
  onRemoveRecord,
  onDelete,
}: {
  item: DmsItem
  structure: DmsStructure
  onDetails: () => void
  onEdit: () => void
  onAction: (action: DmsAction) => void
  onDecide: (action: 'submit' | 'approve' | 'reject') => void
  onRecord: () => void
  onView: () => void
  onConvert: () => void
  onRemoveRecord: () => void
  onDelete: () => void
}) {
  const editable = structure.canEdit && item.library === 'Project Documents' && !item.record.isRecord
  const file = item.kind === 'file'
  const links = file ? officeLinks(item) : null
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button variant="ghost" size="icon-sm" aria-label={`Actions for ${item.name}`} data-testid="dms-actions" />}
      >
        <MoreHorizontal />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onClick={onDetails}>{file ? 'Open' : 'Open folder'}</DropdownMenuItem>
        {file && (
          <DropdownMenuItem onClick={onView} data-testid="dms-view">
            View document
          </DropdownMenuItem>
        )}
        {links && (
          <>
            <DropdownMenuItem onClick={() => window.open(links.online, '_blank', 'noopener,noreferrer')}>
              Open in {links.app} Online
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => window.location.assign(links.desktop)}>
              Open in {links.app} desktop app
            </DropdownMenuItem>
          </>
        )}
        {canEditProperties(item, structure) && <DropdownMenuItem onClick={onEdit}>Edit properties</DropdownMenuItem>}
        {editable && file && !item.checkedOutBy && (
          <DropdownMenuItem onClick={() => onAction('checkout')}>Check out</DropdownMenuItem>
        )}
        {file && item.checkedOutBy && <DropdownMenuItem onClick={() => onAction('checkin')}>Check in</DropdownMenuItem>}
        {structure.canEdit && item.canSubmit && (
          <DropdownMenuItem onClick={() => onDecide('submit')}>Submit for approval</DropdownMenuItem>
        )}
        {item.canDecide && (
          <>
            <DropdownMenuItem onClick={() => onDecide('approve')}>Approve</DropdownMenuItem>
            <DropdownMenuItem onClick={() => onDecide('reject')}>Reject</DropdownMenuItem>
          </>
        )}
        {structure.recordsEnabled && file && !item.record.isRecord && structure.canEdit && (
          <DropdownMenuItem onClick={onRecord}>Make document a record</DropdownMenuItem>
        )}
        {structure.canEdit && item.canConvert && (
          <DropdownMenuItem onClick={onConvert} data-testid="dms-convert">
            Convert to record (PDF)
          </DropdownMenuItem>
        )}
        {item.record.isRecord && structure.canReleaseRecords && (
          <DropdownMenuItem onClick={onRemoveRecord}>Remove record status</DropdownMenuItem>
        )}
        {editable && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onClick={onDelete}>
              Delete
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function ItemDetails({
  item,
  structure,
  nameOf,
  error,
  onClose,
  onEdit,
  onAction,
  onDecide,
  onRecord,
  onView,
  onConvert,
  onRemoveRecord,
}: {
  item: DmsItem
  structure: DmsStructure
  nameOf: (upn: string | null | undefined) => string
  error: string | null
  onClose: () => void
  onEdit: () => void
  onAction: (action: DmsAction) => void
  onDecide: (action: 'submit' | 'approve' | 'reject') => void
  onRecord: () => void
  onView: () => void
  onConvert: () => void
  onRemoveRecord: () => void
}) {
  const rows: [string, string][] = [
    ['Content type', item.contentType],
    ['Document Status', item.status ?? '—'],
    ['Assigned To', nameOf(item.assignedTo)],
    ['Approver', nameOf(item.approver)],
    ['Effective Date', formatDate(item.effectiveDate)],
    ['Review Date', formatDate(item.reviewDate)],
    ['Classification', item.classification ?? '—'],
    ['Version', item.version],
    ['Created by', `${nameOf(item.createdBy)} · ${formatDate(item.createdAt)}`],
    ['Modified', `${nameOf(item.modifiedBy)} · ${formatDate(item.modifiedAt)}`],
  ]
  return (
    <Sheet open onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-md" data-testid="dms-details">
        <SheetHeader>
          <SheetTitle className="flex items-center gap-2 pr-6">
            <ItemIcon item={item} />
            <span className="truncate">{item.name}</span>
          </SheetTitle>
          <SheetDescription>{item.library}</SheetDescription>
        </SheetHeader>
        <div className="flex flex-col gap-4 px-4 pb-6">
          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
          {item.record.isRecord && (
            <div className="rounded-lg border border-governance/30 bg-governance-muted/40 px-3 py-2 text-sm">
              <p className="flex items-center gap-1.5 font-semibold text-governance">
                <Lock className="size-4" aria-hidden />
                Record
              </p>
              <p className="text-xs text-muted-foreground">
                Declared by {nameOf(item.record.declaredBy)} on {formatDate(item.record.declaredAt)}. Locked: it
                can&apos;t be edited or deleted.
              </p>
            </div>
          )}
          {item.template && (
            <a
              href={templateUrl(item.template)}
              download={item.name}
              className="inline-flex w-fit items-center gap-1.5 text-sm font-medium text-primary hover:underline"
            >
              <Download className="size-4" aria-hidden />
              Download ({item.template})
            </a>
          )}
          <dl className="grid grid-cols-[8.5rem_minmax(0,1fr)] gap-y-1.5 text-sm">
            {rows.map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="text-muted-foreground">{k}</dt>
                <dd className="truncate text-foreground">{v}</dd>
              </div>
            ))}
            {Object.entries(item.deal).map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="text-muted-foreground">{k}</dt>
                <dd className="truncate text-foreground">{k === 'Deal Owner' ? nameOf(v) : v}</dd>
              </div>
            ))}
          </dl>

          <div className="flex flex-wrap gap-2">
            {item.kind === 'file' && (
              <Button size="sm" onClick={onView} data-testid="dms-details-view">
                <Eye data-icon="inline-start" />
                View document
              </Button>
            )}
            {canEditProperties(item, structure) && (
              <Button size="sm" variant="outline" onClick={onEdit} data-testid="dms-edit">
                <PenLine data-icon="inline-start" />
                Edit properties
              </Button>
            )}
            {structure.canEdit && item.canSubmit && (
              <Button size="sm" onClick={() => onDecide('submit')}>
                Submit for approval
              </Button>
            )}
            {item.canDecide && (
              <>
                <Button size="sm" onClick={() => onDecide('approve')} data-testid="dms-approve">
                  Approve
                </Button>
                <Button size="sm" variant="outline" onClick={() => onDecide('reject')}>
                  Reject
                </Button>
              </>
            )}
            {structure.canEdit && item.library === 'Project Documents' && !item.record.isRecord && item.kind === 'file' && (
              <Button size="sm" variant="outline" onClick={() => onAction(item.checkedOutBy ? 'checkin' : 'checkout')}>
                <PenLine data-icon="inline-start" />
                {item.checkedOutBy ? 'Check in' : 'Check out'}
              </Button>
            )}
            {structure.recordsEnabled && item.kind === 'file' && !item.record.isRecord && structure.canEdit && (
              <Button size="sm" variant="outline" onClick={onRecord}>
                <Lock data-icon="inline-start" />
                Make document a record
              </Button>
            )}
            {structure.canEdit && item.canConvert && (
              <Button size="sm" variant="outline" onClick={onConvert}>
                <FileCheck2 data-icon="inline-start" />
                Convert to record
              </Button>
            )}
            {item.record.isRecord && structure.canReleaseRecords && (
              <Button size="sm" variant="outline" onClick={onRemoveRecord}>
                Remove record status
              </Button>
            )}
          </div>

          {item.approval.length > 0 && (
            <section aria-label="Approval history">
              <h3 className="mb-1.5 text-sm font-semibold text-foreground">Approval history</h3>
              <ol className="flex flex-col gap-1.5 text-sm">
                {item.approval.map((e, i) => (
                  <li key={i} className="rounded-md border border-border/70 px-3 py-2">
                    <span className="font-medium capitalize text-foreground">{e.action}</span>
                    <span className="text-muted-foreground">
                      {' '}
                      · {e.action === 'notified' ? e.actor : nameOf(e.actor)} · {formatDate(e.at)}
                    </span>
                    {e.comment && <p className="text-xs text-muted-foreground">{e.comment}</p>}
                  </li>
                ))}
              </ol>
            </section>
          )}
        </div>
      </SheetContent>
    </Sheet>
  )
}

const selectClass =
  'h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50'

function PeopleInput({
  id,
  value,
  onChange,
  people,
}: {
  id: string
  value: string
  onChange: (upn: string) => void
  people: Principal[]
}) {
  // `people` is only the directory's first page: what's typed searches all of it on the server,
  // unless it's already someone's sign-in name.
  const typed = value.trim()
  const known = Boolean(rememberedPerson(typed)) || people.some((p) => p.upn.toLowerCase() === typed.toLowerCase())
  const search = useDirectorySearch(known ? '' : value)
  const note = directorySearchNote(search, search.found.length)
  return (
    <>
      <Input
        id={id}
        list={`${id}-people`}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="name@organisation.com"
      />
      {note && (
        <span className="text-xs text-muted-foreground" aria-live="polite">
          {note}
        </span>
      )}
      <datalist id={`${id}-people`}>
        {mergePeople(people, search.found).map((p) => (
          <option key={p.upn} value={p.upn}>
            {p.displayName}
          </option>
        ))}
      </datalist>
    </>
  )
}

function Field({ label, htmlFor, children }: { label: string; htmlFor: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={htmlFor} className="text-xs font-medium text-muted-foreground">
        {label}
      </label>
      {children}
    </div>
  )
}

function CreateDialog({
  type,
  structure,
  workspace,
  people,
  inSet,
  onClose,
  onCreate,
}: {
  type: string
  structure: DmsStructure
  workspace: ApiWorkspace
  people: Principal[]
  inSet: boolean
  onClose: () => void
  onCreate: (body: { contentType: string; name: string; fields: Record<string, string>; deal: Record<string, string> }) => void
}) {
  const isSet = type === 'Deal Document Set'
  const isFolder = type === 'Folder'
  const [name, setName] = useState('')
  const [fields, setFields] = useState<Record<string, string>>({ classification: 'Internal' })
  const [deal, setDeal] = useState<Record<string, string>>({
    Division: workspace.divisionCode,
    'Deal Type': structure.dealTypes[0] ?? '',
    'Deal Stage': structure.dealStages[0] ?? '',
    Classification: 'Confidential',
  })
  const f = (k: string) => (v: string) => setFields((x) => ({ ...x, [k]: v }))
  const d = (k: string) => (v: string) => setDeal((x) => ({ ...x, [k]: v }))
  const valid = isSet ? Boolean(deal['Deal Name']?.trim()) : Boolean(name.trim())

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-lg" data-testid="dms-create-dialog">
        <DialogHeader>
          <DialogTitle>New {type}</DialogTitle>
          <DialogDescription>
            {type === 'Project Proposal'
              ? `Created from the ${structure.proposalTemplate} document template.`
              : isSet
                ? `A Document Set with ${structure.dealSetDefaultContent.join(', ')}, sharing the deal metadata below.`
                : isFolder
                  ? 'A folder in Project Documents.'
                  : inSet
                    ? 'A new document in this Deal Document Set; it inherits the set’s metadata.'
                    : 'A new document in Project Documents.'}
          </DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault()
            // Only a Deal Document Set carries deal metadata; other types send their own fields.
            if (valid)
              onCreate(
                isSet
                  ? { contentType: type, name: deal['Deal Name'], fields: {}, deal }
                  : { contentType: type, name, fields: isFolder ? {} : fields, deal: {} },
              )
          }}
        >
          {!isSet && (
            <Field label="Name" htmlFor="dms-name">
              <Input id="dms-name" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
            </Field>
          )}
          {!isSet && !isFolder && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Assigned To" htmlFor="dms-assigned">
                <PeopleInput id="dms-assigned" value={fields.assignedTo ?? ''} onChange={f('assignedTo')} people={people} />
              </Field>
              <Field label="Approver" htmlFor="dms-approver">
                <PeopleInput id="dms-approver" value={fields.approver ?? ''} onChange={f('approver')} people={people} />
              </Field>
              <Field label="Effective Date" htmlFor="dms-effective">
                <Input id="dms-effective" type="date" value={fields.effectiveDate ?? ''} onChange={(e) => f('effectiveDate')(e.target.value)} />
              </Field>
              <Field label="Review Date" htmlFor="dms-review">
                <Input id="dms-review" type="date" value={fields.reviewDate ?? ''} onChange={(e) => f('reviewDate')(e.target.value)} />
              </Field>
              <Field label="Classification" htmlFor="dms-class">
                <select id="dms-class" className={selectClass} value={fields.classification} onChange={(e) => f('classification')(e.target.value)}>
                  {structure.classifications.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </Field>
            </div>
          )}
          {isSet && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Deal Name" htmlFor="dms-deal-name">
                <Input id="dms-deal-name" value={deal['Deal Name'] ?? ''} onChange={(e) => d('Deal Name')(e.target.value)} autoFocus />
              </Field>
              <Field label="Client / Counterparty" htmlFor="dms-client">
                <Input id="dms-client" value={deal['Client / Counterparty'] ?? ''} onChange={(e) => d('Client / Counterparty')(e.target.value)} />
              </Field>
              <Field label="Deal Owner" htmlFor="dms-owner">
                <PeopleInput id="dms-owner" value={deal['Deal Owner'] ?? ''} onChange={d('Deal Owner')} people={people} />
              </Field>
              <Field label="Division" htmlFor="dms-division">
                <Input id="dms-division" value={deal.Division ?? ''} onChange={(e) => d('Division')(e.target.value)} />
              </Field>
              <Field label="Deal Type" htmlFor="dms-type">
                <select id="dms-type" className={selectClass} value={deal['Deal Type']} onChange={(e) => d('Deal Type')(e.target.value)}>
                  {structure.dealTypes.map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
              </Field>
              <Field label="Deal Stage" htmlFor="dms-stage">
                <select id="dms-stage" className={selectClass} value={deal['Deal Stage']} onChange={(e) => d('Deal Stage')(e.target.value)}>
                  {structure.dealStages.map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
              </Field>
              <Field label="Classification" htmlFor="dms-set-class">
                <select id="dms-set-class" className={selectClass} value={deal.Classification} onChange={(e) => d('Classification')(e.target.value)}>
                  {structure.classifications.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </Field>
              <Field label="Effective Date" htmlFor="dms-set-effective">
                <Input id="dms-set-effective" type="date" value={deal['Effective Date'] ?? ''} onChange={(e) => d('Effective Date')(e.target.value)} />
              </Field>
            </div>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={!valid} data-testid="dms-create-submit">
              Create
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/** Same rule as the API: Project Documents, not a record, not waiting for a decision. */
function canEditProperties(item: DmsItem, structure: DmsStructure) {
  return (
    structure.canEdit &&
    item.library === 'Project Documents' &&
    !item.record.isRecord &&
    item.status !== 'Pending Approval' &&
    item.kind !== 'folder'
  )
}

function EditDialog({
  error,
  item,
  structure,
  people,
  onClose,
  onSave,
}: {
  error: string | null
  item: DmsItem
  structure: DmsStructure
  people: Principal[]
  onClose: () => void
  onSave: (fields: Record<string, unknown>) => Promise<boolean>
}) {
  const isSet = item.kind === 'document_set'
  const [fields, setFields] = useState<Record<string, string>>({
    name: item.name,
    assignedTo: item.assignedTo ?? '',
    approver: item.approver ?? '',
    effectiveDate: item.effectiveDate?.slice(0, 10) ?? '',
    reviewDate: item.reviewDate?.slice(0, 10) ?? '',
    classification: item.classification ?? structure.classifications[0] ?? '',
  })
  const [deal, setDeal] = useState<Record<string, string>>({ ...item.deal })
  const f = (k: string) => (v: string) => setFields((x) => ({ ...x, [k]: v }))
  const d = (k: string) => (v: string) => setDeal((x) => ({ ...x, [k]: v }))
  const valid = isSet ? Boolean(deal['Deal Name']?.trim()) : Boolean(fields.name.trim())

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-lg" data-testid="dms-edit-dialog">
        <DialogHeader>
          <DialogTitle>Edit properties</DialogTitle>
          <DialogDescription>
            {isSet
              ? 'Changes to the deal metadata are shared with every document in this set.'
              : `${item.name} · ${item.contentType}. Set the Approver before submitting for approval.`}
          </DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault()
            if (valid) onSave(isSet ? { deal } : fields)
          }}
        >
          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
          {!isSet && (
            <>
              <Field label="Name" htmlFor="dms-edit-name">
                <Input id="dms-edit-name" value={fields.name} onChange={(e) => f('name')(e.target.value)} />
              </Field>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Assigned To" htmlFor="dms-edit-assigned">
                  <PeopleInput id="dms-edit-assigned" value={fields.assignedTo} onChange={f('assignedTo')} people={people} />
                </Field>
                <Field label="Approver" htmlFor="dms-edit-approver">
                  <PeopleInput id="dms-edit-approver" value={fields.approver} onChange={f('approver')} people={people} />
                </Field>
                <Field label="Effective Date" htmlFor="dms-edit-effective">
                  <Input id="dms-edit-effective" type="date" value={fields.effectiveDate} onChange={(e) => f('effectiveDate')(e.target.value)} />
                </Field>
                <Field label="Review Date" htmlFor="dms-edit-review">
                  <Input id="dms-edit-review" type="date" value={fields.reviewDate} onChange={(e) => f('reviewDate')(e.target.value)} />
                </Field>
                <Field label="Classification" htmlFor="dms-edit-class">
                  <select id="dms-edit-class" className={selectClass} value={fields.classification} onChange={(e) => f('classification')(e.target.value)}>
                    {structure.classifications.map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </Field>
              </div>
            </>
          )}
          {isSet && (
            <div className="grid gap-3 sm:grid-cols-2">
              {Object.keys(deal).map((k) => (
                <Field key={k} label={k} htmlFor={`dms-edit-deal-${k}`}>
                  {k === 'Deal Owner' ? (
                    <PeopleInput id={`dms-edit-deal-${k}`} value={deal[k] ?? ''} onChange={d(k)} people={people} />
                  ) : k === 'Deal Type' || k === 'Deal Stage' || k === 'Classification' ? (
                    <select id={`dms-edit-deal-${k}`} className={selectClass} value={deal[k]} onChange={(e) => d(k)(e.target.value)}>
                      {(k === 'Deal Type' ? structure.dealTypes : k === 'Deal Stage' ? structure.dealStages : structure.classifications).map((o) => (
                        <option key={o}>{o}</option>
                      ))}
                    </select>
                  ) : (
                    <Input
                      id={`dms-edit-deal-${k}`}
                      type={k.includes('Date') ? 'date' : 'text'}
                      value={deal[k] ?? ''}
                      onChange={(e) => d(k)(e.target.value)}
                    />
                  )}
                </Field>
              ))}
            </div>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={!valid} data-testid="dms-edit-save">
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function DecisionDialog({
  item,
  action,
  approverName,
  me,
  error,
  onEdit,
  onClose,
  onConfirm,
}: {
  item: DmsItem
  action: 'submit' | 'approve' | 'reject'
  approverName: string
  me: string | null
  error: string | null
  onEdit: () => void
  onClose: () => void
  onConfirm: (comment: string) => void
}) {
  const [comment, setComment] = useState('')
  // The same rules the API enforces, said before the click rather than after.
  const blocked =
    action !== 'submit'
      ? null
      : !item.approver
        ? 'Set an Approver before submitting.'
        : me && item.approver.toLowerCase() === me.toLowerCase()
          ? 'You are the Approver of this document, and you can’t approve your own submission. Choose a different Approver.'
          : null
  const title = action === 'submit' ? 'Submit for approval' : action === 'approve' ? 'Approve' : 'Reject'
  const needsComment = action === 'reject'
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md" data-testid="dms-decision-dialog">
        <DialogHeader>
          <DialogTitle>
            {title} — {item.name}
          </DialogTitle>
          <DialogDescription>
            {action === 'submit'
              ? blocked
                ? 'It needs a different Approver first.'
                : `${approverName} will be asked to approve it.`
              : action === 'approve'
                ? 'It will be marked Approved, published to Published Documents, and its owner notified.'
                : 'It stays in Project Documents as Rejected, and its owner is notified with your comments.'}
          </DialogDescription>
        </DialogHeader>
        {(blocked || error) && (
          <Alert variant="destructive">
            <AlertDescription>{blocked ?? error}</AlertDescription>
          </Alert>
        )}
        {!blocked && (
          <Textarea
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder={needsComment ? 'Why is it rejected? (required)' : 'Comments (optional)'}
            aria-label="Comments"
          />
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          {blocked && (
            <Button variant="outline" onClick={onEdit} data-testid="dms-decision-edit">
              Edit properties
            </Button>
          )}
          <Button
            variant={action === 'reject' ? 'destructive' : 'default'}
            disabled={Boolean(blocked) || (needsComment && !comment.trim())}
            onClick={() => onConfirm(comment)}
            data-testid="dms-decision-confirm"
          >
            {title}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
