'use client'

/**
 * Administration → Terms of Use (design: docs/design/customer-branding-email-templates-terms.md, section 5;
 * the approved Terms of Use editor screen). Service Administrators only: the API checks every request.
 *
 * Two templates, Workspace and Guest User. A draft is edited with formatting and links, then published as
 * a new version with a reason (the previous version is retired). Acceptances are listed and exported.
 */

import { useEffect, useMemo, useState } from 'react'
import { Download } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Textarea } from '@/components/ui/textarea'
import { ToneBadge } from '@/components/shared/status'
import type { Navigate } from '@/components/shared/views'
import { ActionError, GovernancePage, LoadingRows, errorText, formatWhen, useLoad } from '@/components/shared/governance/kit-page'
import { RichTextEditor } from '@/components/shared/administration/rich-text-editor'
import { TermsAcceptanceCard } from '@/components/shared/terms/terms-acceptance'
import { downloadFile } from '@/lib/api/client'
import {
  discardTermsDraft,
  getCurrentTerms,
  getTermsAcceptances,
  getTermsTemplate,
  getTermsVersion,
  publishTerms,
  retireTerms,
  saveTermsDraft,
  termsAcceptancesCsvPath,
  type AcceptanceFilters,
  type PublishedTerms,
  type ReaderBranding,
  type TermsTemplate,
} from '@/lib/api/terms'

type Tab = TermsTemplate | 'acceptances'

const TABS: { key: Tab; label: string }[] = [
  { key: 'workspace', label: 'Workspace' },
  { key: 'guest', label: 'Guest User' },
  { key: 'acceptances', label: 'Acceptances' },
]

export function TermsOfUsePage(_: { navigate: Navigate }) {
  const [tab, setTab] = useState<Tab>('workspace')
  return (
    <GovernancePage
      title="Terms of Use"
      description="The Workspace Terms are accepted by nominated Business Owners; the Guest User Terms by nominated Guest Sponsors, and acknowledged when a guest is renewed. Publishing creates a new version; earlier acceptances are kept."
      testId="terms-of-use"
    >
      <div role="tablist" aria-label="Terms of Use" className="flex gap-1 border-b border-border/70">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            onClick={() => setTab(t.key)}
            className={`-mb-px border-b-2 px-3 py-2 text-sm ${tab === t.key ? 'border-primary font-semibold text-primary' : 'border-transparent text-muted-foreground hover:text-foreground'}`}
            data-testid={`terms-tab-${t.key}`}
          >
            {t.label}
          </button>
        ))}
      </div>
      {tab === 'acceptances' ? <Acceptances /> : <TermsEditor key={tab} template={tab} />}
    </GovernancePage>
  )
}

function ReasonDialog({
  open, title, description, min, confirm, onClose, onConfirm,
}: {
  open: boolean
  title: string
  description: string
  min: number
  confirm: string
  onClose: () => void
  onConfirm: (reason: string) => Promise<void>
}) {
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    if (open) {
      setReason('')
      setError(null)
    }
  }, [open])
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o && !busy) onClose() }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <Textarea
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          rows={3}
          maxLength={1000}
          aria-label="Reason"
          placeholder={`Reason (at least ${min} characters)`}
          data-testid="terms-reason"
        />
        {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button
            disabled={busy || reason.trim().length < min}
            onClick={async () => {
              setBusy(true)
              setError(null)
              try {
                await onConfirm(reason.trim())
                onClose()
              } catch (cause) {
                setError(errorText(cause, "That didn't work."))
              } finally {
                setBusy(false)
              }
            }}
            data-testid="terms-reason-confirm"
          >
            {confirm}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function TermsEditor({ template }: { template: TermsTemplate }) {
  const { data, error, loading, reload } = useLoad((signal) => getTermsTemplate(template, signal))
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [asking, setAsking] = useState<'publish' | 'retire' | null>(null)
  const [preview, setPreview] = useState<PublishedTerms | null>(null)
  const [branding, setBranding] = useState<ReaderBranding | null>(null)

  useEffect(() => {
    if (data) {
      setTitle(data.draft.title)
      setBody(data.draft.body)
    }
  }, [data])
  useEffect(() => {
    const ctrl = new AbortController()
    getCurrentTerms(template, ctrl.signal).then((r) => setBranding(r.branding)).catch(() => undefined)
    return () => ctrl.abort()
  }, [template])
  const dirty = useMemo(() => !!data && (title !== data.draft.title || body !== data.draft.body), [data, title, body])

  if (error) return <ActionError message={error} />
  if (loading || !data) return <LoadingRows rows={6} />

  const step = async (fn: () => Promise<unknown>, done: string) => {
    setBusy(true)
    setFailure(null)
    setMessage(null)
    try {
      await fn()
      setMessage(done)
      reload()
    } catch (cause) {
      setFailure(errorText(cause, "That didn't work."))
    } finally {
      setBusy(false)
    }
  }
  const next = (data.versions[0]?.version ?? 0) + 1
  const canPublish = (data.hasDraft || dirty || !data.current) && !!title.trim() && !!body.replace(/<[^>]*>/g, '').trim()

  return (
    <div className="flex flex-col gap-4" data-testid={`terms-editor-${template}`}>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-semibold text-foreground">{data.templateName}</span>
        <span className="text-muted-foreground">· accepted by the {data.audience}</span>
        {data.current ? (
          <ToneBadge tone="success">Version {data.current.version} published {formatWhen(data.current.publishedAt)}</ToneBadge>
        ) : (
          <ToneBadge tone="neutral">Not published: no acceptance is asked</ToneBadge>
        )}
        {(data.hasDraft || dirty) && <ToneBadge tone="warning">{dirty ? 'Unsaved changes' : 'Draft saved'}</ToneBadge>}
      </div>

      <label className="flex flex-col gap-1 text-sm">
        <span className="font-medium text-foreground">Title</span>
        <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={150} data-testid="terms-title-input" />
      </label>
      <div className="flex flex-col gap-1">
        <span id={`terms-body-label-${template}`} className="text-sm font-medium text-foreground">Terms</span>
        <RichTextEditor
          value={body}
          onChange={setBody}
          labelId={`terms-body-label-${template}`}
          fields={data.placeholders}
          testId="terms-editor"
          minHeight={280}
        />
        <p className="text-xs text-muted-foreground">
          Link to intranet policies with the link button. Fields such as {'{{workspace.name}}'} are filled in when the terms are shown.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button variant="outline" disabled={busy || !dirty} onClick={() => step(() => saveTermsDraft(template, title, body), 'Draft saved.')} data-testid="terms-save-draft">
          Save draft
        </Button>
        <Button
          variant="outline"
          disabled={busy || !data.hasDraft}
          onClick={() => step(() => discardTermsDraft(template), 'Draft discarded.')}
          data-testid="terms-discard-draft"
        >
          Discard draft
        </Button>
        <Button
          variant="outline"
          disabled={busy}
          onClick={() =>
            setPreview({
              template, templateName: data.templateName, audience: data.audience, version: next, title, body, hash: '', publishedAt: null,
            })
          }
          data-testid="terms-preview"
        >
          Preview as reader
        </Button>
        <span className="flex-1" />
        <Button variant="outline" disabled={busy || !data.current} onClick={() => setAsking('retire')} data-testid="terms-retire">
          Retire
        </Button>
        <Button disabled={busy || !canPublish} onClick={() => setAsking('publish')} data-testid="terms-publish">
          Publish version {next}
        </Button>
      </div>
      {message && <p className="text-sm text-muted-foreground" role="status">{message}</p>}
      <ActionError message={failure} />

      <section className="flex flex-col gap-2" aria-label="Versions">
        <h3 className="text-sm font-semibold text-foreground">Versions</h3>
        {data.versions.length === 0 ? (
          <p className="text-sm text-muted-foreground">No version has been published.</p>
        ) : (
          <Table data-testid="terms-versions">
            <TableHeader>
              <TableRow>
                <TableHead>Version</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Published</TableHead>
                <TableHead>Reason</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.versions.map((v) => (
                <TableRow key={v.version}>
                  <TableCell>{v.version}</TableCell>
                  <TableCell>
                    <ToneBadge tone={v.status === 'Published' ? 'success' : 'neutral'}>{v.status}</ToneBadge>
                  </TableCell>
                  <TableCell>{formatWhen(v.publishedAt)}{v.publishedBy ? ` by ${v.publishedBy}` : ''}</TableCell>
                  <TableCell className="max-w-[320px] truncate" title={v.reason ?? ''}>{v.reason}</TableCell>
                  <TableCell className="text-right">
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => getTermsVersion(template, v.version).then(setPreview, (cause) => setFailure(errorText(cause, "Couldn't open that version.")))}
                    >
                      View
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </section>

      <Dialog open={preview !== null} onOpenChange={(o) => { if (!o) setPreview(null) }}>
        <DialogContent className="max-w-xl overflow-hidden p-0" data-testid="terms-preview-dialog">
          {preview && (
            <TermsAcceptanceCard
              terms={preview}
              branding={branding}
              context={{ workspaceName: 'Example workspace', classification: 'Confidential', guestName: 'Example Guest', meta: 'Preview' }}
              declineLabel="Close preview"
              onAccept={() => setPreview(null)}
              onDecline={() => setPreview(null)}
            />
          )}
        </DialogContent>
      </Dialog>

      <ReasonDialog
        open={asking === 'publish'}
        title={`Publish version ${next}`}
        description="From now on, nominated people accept this version when they approve. Earlier acceptances are kept; nobody is asked to accept again retrospectively."
        min={data.minReason}
        confirm="Publish"
        onClose={() => setAsking(null)}
        onConfirm={async (reason) => {
          if (dirty) await saveTermsDraft(template, title, body)
          await publishTerms(template, reason)
          setMessage(`Version ${next} published.`)
          reload()
        }}
      />
      <ReasonDialog
        open={asking === 'retire'}
        title={`Retire version ${data.current?.version ?? ''}`}
        description="With no published version, no acceptance is asked until a new version is published."
        min={data.minReason}
        confirm="Retire"
        onClose={() => setAsking(null)}
        onConfirm={async (reason) => {
          await retireTerms(template, reason)
          setMessage('Retired.')
          reload()
        }}
      />
    </div>
  )
}

function Acceptances() {
  const [template, setTemplate] = useState<TermsTemplate | ''>('')
  const [q, setQ] = useState('')
  const [version, setVersion] = useState('')
  const [applied, setApplied] = useState<AcceptanceFilters>({ template: '', q: '', version: null })
  const [failure, setFailure] = useState<string | null>(null)
  return (
    <div className="flex flex-col gap-3" data-testid="terms-acceptances">
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          setApplied({ template, q, version: version ? Number(version) : null })
        }}
      >
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          Template
          <select
            value={template}
            onChange={(e) => setTemplate(e.target.value as TermsTemplate | '')}
            className="h-9 rounded-md border border-input bg-background px-2 text-sm text-foreground"
            data-testid="terms-acceptances-template"
          >
            <option value="">Both</option>
            <option value="workspace">Workspace</option>
            <option value="guest">Guest User</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          Person, workspace, guest or request
          <Input value={q} onChange={(e) => setQ(e.target.value)} className="w-64" data-testid="terms-acceptances-q" />
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          Version
          <Input value={version} onChange={(e) => setVersion(e.target.value.replace(/\D/g, ''))} className="w-20" inputMode="numeric" />
        </label>
        <Button type="submit" variant="outline">Filter</Button>
        <span className="flex-1" />
        <Button
          type="button"
          variant="outline"
          onClick={() => downloadFile(termsAcceptancesCsvPath(applied)).catch((cause) => setFailure(errorText(cause, "Couldn't download the CSV.")))}
          data-testid="terms-acceptances-csv"
        >
          <Download className="size-4" aria-hidden /> Download CSV
        </Button>
      </form>
      <p className="text-xs text-muted-foreground">
        Each row is one acceptance, kept as it was recorded. How long acceptance records are kept is still to be decided.
      </p>
      <ActionError message={failure} />
      <AcceptanceTable key={JSON.stringify(applied)} filters={applied} />
    </div>
  )
}

function AcceptanceTable({ filters }: { filters: AcceptanceFilters }) {
  const { data, error, loading } = useLoad((signal) => getTermsAcceptances(filters, signal))
  return (
    <>
      <ActionError message={error} />
      {loading && !data ? (
        <LoadingRows rows={5} />
      ) : data && data.items.length === 0 ? (
        <p className="text-sm text-muted-foreground">No acceptances recorded.</p>
      ) : data ? (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>When</TableHead>
              <TableHead>Person</TableHead>
              <TableHead>Role</TableHead>
              <TableHead>Terms</TableHead>
              <TableHead>For</TableHead>
              <TableHead>Context</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.items.map((r) => (
              <TableRow key={r.id} data-testid="terms-acceptance-row">
                <TableCell>{formatWhen(r.at)}</TableCell>
                <TableCell title={r.upn}>{r.name}</TableCell>
                <TableCell>{r.role}</TableCell>
                <TableCell>{r.templateName} v{r.version}</TableCell>
                <TableCell className="max-w-[260px] truncate" title={r.workspaceName ?? r.guest ?? ''}>
                  {r.workspaceName ?? r.guest ?? '—'}
                  {r.requestId ? ` · ${r.requestId}` : ''}
                </TableCell>
                <TableCell>{r.context}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : null}
    </>
  )
}
