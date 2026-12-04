'use client'

/** Term sets and their terms (spec 16): browse, propose a term, rename, deprecate / restore. */

import { useState } from 'react'
import { Archive, ArchiveRestore, Pencil, Plus, X } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { Panel } from '@/components/shared/panel'
import { StatusIndicator, ToneBadge } from '@/components/shared/status'
import { can, useEntitlements } from '@/hooks/use-entitlements'
import { ApiError } from '@/lib/api/client'
import { addTerm, updateTerm, type Term, type TermSet } from '@/lib/api/taxonomy'

function message(e: unknown) {
  return e instanceof ApiError || e instanceof Error ? e.message : 'Something went wrong.'
}

export function TermSetsPanel({ termSets, onChanged }: { termSets: TermSet[]; onChanged: (ts: TermSet) => void }) {
  const [active, setActive] = useState(termSets[0]?.id ?? '')
  return (
    <Panel
      title="Term sets"
      description="The vocabulary used to tag workspaces. Anyone can propose a term; every change is audited."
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
  const [label, setLabel] = useState('')
  const [description, setDescription] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // Terms are edited only in the RENORYS store, and only by people holding the permission the API checks.
  const mayManage = can(useEntitlements(), 'workspace.taxonomy.manage')
  const readOnly = termSet.source !== 'polaris' || !mayManage

  const run = async (fn: () => Promise<TermSet>) => {
    setBusy(true)
    setError(null)
    try {
      onChanged(await fn())
      return true
    } catch (e) {
      setError(message(e))
      return false
    } finally {
      setBusy(false)
    }
  }

  const add = async () => {
    if (await run(() => addTerm(termSet.id, label.trim(), description.trim()))) {
      setLabel('')
      setDescription('')
    }
  }

  const active = termSet.terms.filter((t) => !t.deprecated).length
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        <span>{termSet.description}</span>
        <ToneBadge tone="neutral">{termSet.multiValue ? 'Several terms per workspace' : 'One term per workspace'}</ToneBadge>
        <ToneBadge tone={termSet.source !== 'polaris' ? 'governance' : 'info'}>
          {termSet.source !== 'polaris' ? 'SharePoint Term Store' : 'RENORYS term store'}
        </ToneBadge>
        {termSet.source === 'polaris' && !mayManage && <ToneBadge tone="neutral">View only</ToneBadge>}
        <span>
          {active} active · {termSet.terms.length - active} deprecated
        </span>
      </div>

      {termSet.terms.length === 0 ? (
        <p className="text-sm text-muted-foreground">No terms yet.</p>
      ) : (
        <ul className="divide-y divide-border/70 rounded-lg border border-border/70">
          {termSet.terms.map((t) => (
            <TermRow key={t.id} term={t} disabled={busy || readOnly} onSave={(patch) => run(() => updateTerm(termSet.id, t.id, patch))} />
          ))}
        </ul>
      )}

      {!readOnly && (
        <div className="flex flex-wrap items-end gap-2">
          <Input
            className="w-56"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder={`New ${termSet.name.toLowerCase()} term`}
            aria-label="New term label"
            maxLength={120}
          />
          <Input
            className="min-w-48 flex-1"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Description (optional)"
            aria-label="New term description"
            maxLength={500}
          />
          <Tooltip>
            <TooltipTrigger render={<Button onClick={add} disabled={busy || !label.trim()} />}>
              <Plus /> Add term
            </TooltipTrigger>
            <TooltipContent>Adds the term to this set straight away. The change is audited.</TooltipContent>
          </Tooltip>
        </div>
      )}
      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  )
}

function TermRow({
  term,
  disabled,
  onSave,
}: {
  term: Term
  disabled: boolean
  onSave: (patch: { label?: string; deprecated?: boolean }) => Promise<boolean>
}) {
  const [editing, setEditing] = useState(false)
  const [label, setLabel] = useState(term.label)

  return (
    <li className="flex flex-wrap items-center gap-2 px-3 py-2">
      {editing ? (
        <form
          className="flex flex-1 items-center gap-2"
          onSubmit={async (e) => {
            e.preventDefault()
            if (await onSave({ label: label.trim() })) setEditing(false)
          }}
        >
          <Input value={label} onChange={(e) => setLabel(e.target.value)} aria-label="Term label" className="max-w-xs" autoFocus />
          <Button type="submit" size="sm" disabled={disabled || !label.trim()}>
            Save
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="Cancel"
            onClick={() => {
              setEditing(false)
              setLabel(term.label)
            }}
          >
            <X />
          </Button>
        </form>
      ) : (
        <div className="flex min-w-0 flex-1 flex-col">
          <span className={term.deprecated ? 'text-sm text-muted-foreground line-through' : 'text-sm font-medium'}>
            {term.label}
          </span>
          {term.description && <span className="text-xs text-muted-foreground">{term.description}</span>}
        </div>
      )}
      {term.deprecated && <StatusIndicator tone="neutral">Deprecated</StatusIndicator>}
      {!editing && (
        <div className="flex items-center gap-1">
          <Tooltip>
            <TooltipTrigger
              render={
                <Button variant="ghost" size="icon-sm" aria-label={`Rename ${term.label}`} disabled={disabled} onClick={() => setEditing(true)} />
              }
            >
              <Pencil />
            </TooltipTrigger>
            <TooltipContent>Rename — workspaces keep their tag; only the label changes.</TooltipContent>
          </Tooltip>
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`${term.deprecated ? 'Restore' : 'Deprecate'} ${term.label}`}
                  disabled={disabled}
                  onClick={() => onSave({ deprecated: !term.deprecated })}
                />
              }
            >
              {term.deprecated ? <ArchiveRestore /> : <Archive />}
            </TooltipTrigger>
            <TooltipContent>
              {term.deprecated
                ? 'Restore — the term can be applied again.'
                : 'Deprecate — it stays on workspaces already tagged, but can’t be newly applied.'}
            </TooltipContent>
          </Tooltip>
        </div>
      )}
    </li>
  )
}
