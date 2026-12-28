'use client'

/**
 * Term sets and their terms (spec 16): browse, add, edit, deprecate, reactivate and delete
 * permanently, with explicit actions in each row's "⋯" menu (UAT, 28 Dec 2026: no ambiguous icons).
 *
 * Division terms carry a mandatory, unique short code (upper case), the one the governed naming
 * engine uses ("IT-ProjectX-CONF"). Taxonomy is the single source of divisions: what is active here
 * is what Create Workspace offers, at once. A deprecated term stays on existing workspaces for
 * history, reports and audit, but can't be newly assigned. Delete permanently is only for a
 * deprecated term nothing uses. Changing a short code renames nothing that exists.
 */

import { useState } from 'react'
import { Archive, ArchiveRestore, Loader2, MoreHorizontal, Pencil, Plus, Trash2 } from 'lucide-react'

import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Panel } from '@/components/shared/panel'
import { StatusIndicator, ToneBadge } from '@/components/shared/status'
import { can, useEntitlements } from '@/hooks/use-entitlements'
import { ApiError } from '@/lib/api/client'
import {
  addTerm,
  deleteTerm,
  deprecateTerm,
  reactivateTerm,
  termUsage,
  updateTerm,
  type Term,
  type TermSet,
} from '@/lib/api/taxonomy'

const DIVISION = 'division'
const CODE = /^[A-Z0-9]{2,8}$/

function message(e: unknown) {
  return e instanceof ApiError || e instanceof Error ? e.message : 'Something went wrong.'
}

/** A conflict with a deprecated term: the page offers to reactivate it instead. */
function deprecatedHolder(e: unknown): string | null {
  if (!(e instanceof ApiError) || e.status !== 409) return null
  const d = (e.body as { detail?: { termId?: string; deprecated?: boolean } } | undefined)?.detail
  return d?.deprecated && d.termId ? d.termId : null
}

const cleanCode = (value: string) => value.replace(/\s+/g, '').toUpperCase()

export function TermSetsPanel({ termSets, onChanged }: { termSets: TermSet[]; onChanged: (ts: TermSet) => void }) {
  const [active, setActive] = useState(termSets[0]?.id ?? '')
  return (
    <Panel
      title="Term sets"
      description="The vocabulary used across RENORYS. Only active terms can be newly assigned; every change is audited."
    >
      <Tabs value={active} onValueChange={(v) => setActive(String(v))}>
        <div className="overflow-x-auto pb-1">
          <TabsList aria-label="Term sets">
            {termSets.map((ts) => (
              <TabsTrigger key={ts.id} value={ts.id}>
                {ts.name}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>
        {termSets.map((ts) => (
          <TabsContent key={ts.id} value={ts.id} className="pt-3">
            <TermSetEditor termSet={ts} onChanged={onChanged} />
          </TabsContent>
        ))}
      </Tabs>
    </Panel>
  )
}

function TermSetEditor({ termSet, onChanged }: { termSet: TermSet; onChanged: (ts: TermSet) => void }) {
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState<Term | null>(null)
  const [error, setError] = useState<{ text: string; reactivate: Term | null } | null>(null)
  const [busy, setBusy] = useState(false)
  // Terms are edited only in the RENORYS store, and only by people holding the permission the API checks.
  const mayManage = can(useEntitlements(), 'workspace.taxonomy.manage')
  const readOnly = termSet.source !== 'polaris' || !mayManage
  const isDivision = termSet.id === DIVISION
  const noun = isDivision ? 'division' : 'term'

  /** Runs a change; a conflict with a deprecated term offers Reactivate. True when it worked. */
  const run = async (fn: () => Promise<TermSet>) => {
    setBusy(true)
    setError(null)
    try {
      onChanged(await fn())
      return true
    } catch (e) {
      const held = deprecatedHolder(e)
      setError({ text: message(e), reactivate: held ? (termSet.terms.find((t) => t.id === held) ?? null) : null })
      return false
    } finally {
      setBusy(false)
    }
  }

  const active = termSet.terms.filter((t) => !t.deprecated).length
  return (
    <div className="flex flex-col gap-3" data-testid={`termset-${termSet.id}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <span>{termSet.description}</span>
            <ToneBadge tone="neutral">{termSet.multiValue ? 'Several terms per workspace' : 'One term per workspace'}</ToneBadge>
            <ToneBadge tone={termSet.source !== 'polaris' ? 'governance' : 'info'}>
              {termSet.source !== 'polaris' ? 'SharePoint Term Store' : 'RENORYS term store'}
            </ToneBadge>
            {termSet.source === 'polaris' && !mayManage && <ToneBadge tone="neutral">View only</ToneBadge>}
          </div>
          <span className="text-sm text-muted-foreground" data-testid="termset-counts">
            {active} active · {termSet.terms.length - active} deprecated
          </span>
        </div>
        {!readOnly && !adding && (
          <Button onClick={() => { setAdding(true); setEditing(null); setError(null) }} data-testid="term-add-open">
            <Plus /> Add {noun}
          </Button>
        )}
      </div>

      {adding && (
        <TermForm
          title={`Add ${noun}`}
          isDivision={isDivision}
          noun={noun}
          busy={busy}
          submitLabel={`Add ${noun}`}
          onCancel={() => { setAdding(false); setError(null) }}
          onSubmit={async (v) => {
            if (await run(() => addTerm(termSet.id, v.label, v.description, isDivision ? v.code : undefined))) setAdding(false)
          }}
        />
      )}

      {error && (
        <Alert variant={error.reactivate ? 'default' : 'destructive'} data-testid="term-error">
          <AlertDescription className="flex flex-wrap items-center gap-2">
            <span>{error.text}</span>
            {error.reactivate && !readOnly && (
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                data-testid="term-reactivate-suggested"
                onClick={async () => {
                  const t = error.reactivate!
                  if (await run(() => reactivateTerm(termSet.id, t.id))) setAdding(false)
                }}
              >
                <ArchiveRestore /> Reactivate {error.reactivate.label}
              </Button>
            )}
          </AlertDescription>
        </Alert>
      )}

      {termSet.terms.length === 0 ? (
        <p className="text-sm text-muted-foreground">No terms yet.</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border/70">
          <table className="w-full text-sm" data-testid="term-table">
            <thead>
              <tr className="border-b border-border/70 text-left text-xs text-muted-foreground">
                <th className="px-3 py-2 font-medium">{isDivision ? 'Division' : 'Term'}</th>
                {isDivision && <th className="px-3 py-2 font-medium">Code</th>}
                <th className="px-3 py-2 font-medium">Status</th>
                <th className="w-12 px-3 py-2" aria-label="Actions" />
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {termSet.terms.map((t) =>
                editing?.id === t.id ? (
                  <tr key={t.id}>
                    <td colSpan={isDivision ? 4 : 3} className="p-3">
                      <TermForm
                        title={`Edit ${t.label}`}
                        isDivision={isDivision}
                        noun={noun}
                        busy={busy}
                        initial={t}
                        submitLabel="Save"
                        onCancel={() => { setEditing(null); setError(null) }}
                        onSubmit={async (v) => {
                          const patch: { label?: string; description?: string; code?: string } = {}
                          if (v.label !== t.label) patch.label = v.label
                          if ((v.description || null) !== (t.description || null)) patch.description = v.description
                          if (isDivision && v.code !== (t.code ?? '')) patch.code = v.code
                          if (!Object.keys(patch).length || (await run(() => updateTerm(termSet.id, t.id, patch)))) setEditing(null)
                        }}
                      />
                    </td>
                  </tr>
                ) : (
                  <TermRow
                    key={t.id}
                    term={t}
                    termSetId={termSet.id}
                    isDivision={isDivision}
                    disabled={busy || readOnly}
                    readOnly={readOnly}
                    onEdit={() => { setEditing(t); setAdding(false); setError(null) }}
                    onRun={run}
                  />
                ),
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

interface FormValue {
  label: string
  code: string
  description: string
}

/** Add or edit a term. Division: name and short code mandatory; the code is upper-cased as typed. */
function TermForm({
  title,
  isDivision,
  noun,
  busy,
  initial,
  submitLabel,
  onCancel,
  onSubmit,
}: {
  title: string
  isDivision: boolean
  noun: string
  busy: boolean
  initial?: Term
  submitLabel: string
  onCancel: () => void
  onSubmit: (v: FormValue) => Promise<void>
}) {
  const [label, setLabel] = useState(initial?.label ?? '')
  const [code, setCode] = useState(initial?.code ?? '')
  const [description, setDescription] = useState(initial?.description ?? '')
  const codeValid = !isDivision || CODE.test(code)
  const codeChanged = !!initial?.code && code !== initial.code
  const ready = label.trim().length > 0 && codeValid
  const why = !label.trim()
    ? `Enter the ${noun} name.`
    : !codeValid
      ? 'Enter a short code of 2 to 8 letters or digits.'
      : undefined

  return (
    <form
      className="flex flex-col gap-3 rounded-lg border border-border/70 bg-card p-4"
      aria-label={title}
      data-testid="term-form"
      onSubmit={async (e) => {
        e.preventDefault()
        if (ready) await onSubmit({ label: label.trim(), code, description: description.trim() })
      }}
    >
      <h4 className="text-sm font-semibold text-foreground">{title}</h4>
      <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
        {isDivision ? 'Division name' : 'Term'} <span className="sr-only">(required)</span>
        <Input
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          placeholder={isDivision ? 'e.g. Redburn' : `New ${noun}`}
          aria-label={isDivision ? 'Division name' : 'Term label'}
          aria-required
          maxLength={120}
          autoFocus
        />
      </label>
      {isDivision && (
        <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
          Division short code <span className="sr-only">(required)</span>
          <Input
            value={code}
            onChange={(e) => setCode(cleanCode(e.target.value))}
            placeholder="RBN"
            aria-label="Division short code"
            aria-required
            maxLength={8}
            className="font-mono uppercase"
            data-testid="term-code"
          />
          <span className="font-normal">Unique code used in governed workspace naming, such as IT-ProjectX-CONF.</span>
          {codeChanged && (
            <span className="font-normal text-warning-foreground" data-testid="term-code-change-note">
              Existing workspaces, site URLs and access groups keep their current names. New workspaces use {code || 'the new code'}; {initial?.code} stays reserved.
            </span>
          )}
        </label>
      )}
      <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
        Description (optional)
        <Input
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder={`Enter a description of the ${noun}…`}
          aria-label={`${isDivision ? 'Division' : 'Term'} description`}
          maxLength={500}
        />
      </label>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onCancel} disabled={busy}>
          Cancel
        </Button>
        <span title={why} className="inline-flex">
          <Button type="submit" disabled={busy || !ready} data-testid="term-submit">
            {busy ? <Loader2 className="animate-spin" /> : initial ? null : <Plus />}
            {submitLabel}
          </Button>
        </span>
      </div>
    </form>
  )
}

function TermRow({
  term,
  termSetId,
  isDivision,
  disabled,
  readOnly,
  onEdit,
  onRun,
}: {
  term: Term
  termSetId: string
  isDivision: boolean
  disabled: boolean
  readOnly: boolean
  onEdit: () => void
  onRun: (fn: () => Promise<TermSet>) => Promise<boolean>
}) {
  /** Delete permanently, once its usage has been read: null, checking, blocked (why) or confirm. */
  const [deleting, setDeleting] = useState<null | 'checking' | { blocked: string | null }>(null)

  const askDelete = async () => {
    setDeleting('checking')
    try {
      const used = await termUsage(termSetId, term.id)
      const parts = [
        used.workspaces ? `${used.workspaces} workspace${used.workspaces === 1 ? '' : 's'}` : '',
        used.tagged ? `${used.tagged} tagged workspace${used.tagged === 1 ? '' : 's'}` : '',
      ].filter(Boolean)
      setDeleting({
        blocked: parts.length
          ? `Still recorded on ${parts.join(' and ')}: it stays deprecated so their history, reports and audit keep it.`
          : null,
      })
    } catch (e) {
      setDeleting({ blocked: message(e) })
    }
  }

  return (
    <>
      <tr data-testid="term-row" data-term={term.id} data-deprecated={term.deprecated ? 'true' : 'false'}>
        <td className="px-3 py-2">
          <div className="flex min-w-0 flex-col">
            <span className={term.deprecated ? 'text-muted-foreground line-through' : 'font-medium text-foreground'}>
              {term.label}
            </span>
            {term.description && <span className="text-xs text-muted-foreground">{term.description}</span>}
            {isDivision && !!term.formerCodes?.length && (
              <span className="text-xs text-muted-foreground">Former codes: {term.formerCodes.join(', ')} (kept by existing workspaces)</span>
            )}
          </div>
        </td>
        {isDivision && (
          <td className="px-3 py-2 font-mono text-foreground" data-testid="term-code-cell">
            {term.code ?? <span className="font-sans text-xs text-destructive">No code: can’t be used</span>}
          </td>
        )}
        <td className="px-3 py-2">
          {term.deprecated ? (
            <StatusIndicator tone="neutral">Deprecated</StatusIndicator>
          ) : (
            <StatusIndicator tone="success">Active</StatusIndicator>
          )}
        </td>
        <td className="px-3 py-2 text-right">
          {!readOnly && (
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${term.label}`} disabled={disabled} />
                }
              >
                <MoreHorizontal aria-hidden />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-64">
                <DropdownMenuItem onClick={onEdit}>
                  <Pencil aria-hidden /> Edit
                </DropdownMenuItem>
                {term.deprecated ? (
                  <DropdownMenuItem onClick={() => void onRun(() => reactivateTerm(termSetId, term.id))}>
                    <ArchiveRestore aria-hidden />
                    <span className="flex flex-col">
                      Reactivate
                      <span className="text-xs text-muted-foreground">Can be assigned to new workspaces again</span>
                    </span>
                  </DropdownMenuItem>
                ) : (
                  <DropdownMenuItem onClick={() => void onRun(() => deprecateTerm(termSetId, term.id))}>
                    <Archive aria-hidden />
                    <span className="flex flex-col">
                      Deprecate
                      <span className="text-xs text-muted-foreground">Existing workspaces keep it; not newly assignable</span>
                    </span>
                  </DropdownMenuItem>
                )}
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  variant="destructive"
                  disabled={!term.deprecated}
                  onClick={() => void askDelete()}
                >
                  <Trash2 aria-hidden />
                  <span className="flex flex-col">
                    Delete permanently
                    {!term.deprecated && <span className="text-xs text-muted-foreground">Deprecate it first</span>}
                  </span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </td>
      </tr>
      {deleting && (
        <tr>
          <td colSpan={isDivision ? 4 : 3} className="bg-muted/30 px-3 py-2" data-testid="term-delete-confirm">
            {deleting === 'checking' ? (
              <span className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="size-4 animate-spin" /> Checking where {term.label} is used…
              </span>
            ) : deleting.blocked ? (
              <span className="flex flex-wrap items-center gap-2 text-sm">
                <span className="text-muted-foreground">{deleting.blocked}</span>
                <Button size="sm" variant="ghost" onClick={() => setDeleting(null)}>
                  Close
                </Button>
              </span>
            ) : (
              <span className="flex flex-wrap items-center gap-2 text-sm">
                <span>
                  Delete <strong>{term.label}</strong> permanently? Nothing uses it. This can’t be undone and is audited.
                </span>
                <Button
                  size="sm"
                  variant="destructive"
                  disabled={disabled}
                  data-testid="term-delete-now"
                  onClick={async () => {
                    if (await onRun(() => deleteTerm(termSetId, term.id))) setDeleting(null)
                  }}
                >
                  Delete permanently
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setDeleting(null)}>
                  Cancel
                </Button>
              </span>
            )}
          </td>
        </tr>
      )}
    </>
  )
}
