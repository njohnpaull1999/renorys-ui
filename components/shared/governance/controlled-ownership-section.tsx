'use client'

/**
 * Settings › Controlled Ownership (Service Administrators). Shows the saved configuration, never
 * illustrative values, and changes it with a reason (GET/PUT /governance/controlled-ownership).
 *
 * Saving changes which workspaces may be controlled from now on. It never converts an existing
 * workspace: an existing one becomes controlled only through a previewed reconciliation on Ownership
 * Reconciliation, and stops only through its rollback. Whether a new request is controlled is settled
 * when it is submitted. The business model and the Technical Owner identities stay deployment settings.
 */

import { useCallback, useEffect, useMemo, useState } from 'react'
import { ExternalLink, History, Plus, Trash2 } from 'lucide-react'

import {
  getControlledOwnership,
  saveControlledOwnership,
  type ControlledMode,
  type ControlledOwnershipChange,
  type ControlledOwnershipView,
} from '@/lib/api/governance'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { ToneBadge } from '@/components/shared/status'
import { InfoTip, LoadingRows, errorText, formatWhen, shortUpn } from '@/components/shared/governance/kit-page'
import { useUnsavedChanges } from '@/lib/unsaved-guard'
import { cn } from '@/lib/utils'

type Draft = Omit<ControlledOwnershipChange, 'reason'>

function draftOf(v: ControlledOwnershipView): Draft {
  return {
    mode: v.mode,
    templates: [...v.templates],
    divisions: [...v.divisions],
    included: v.included.map((i) => i.key),
    exempt: v.exempt.map((e) => ({ workspace: e.key, reason: e.reason ?? '', approver: e.approver ?? '', expires: e.expires ?? '' })),
    batchSize: v.batchSize,
  }
}

const MANDATORY = [
  'The Technical Owner is the only Microsoft 365 owner; Business Owners are members.',
  'Business Owners cannot add people through Microsoft 365: access goes through RENORYS approvals.',
  'RENORYS never signs in as the Technical Owner; any sign-in by it raises a security alert.',
  'Adoption of an existing workspace is always previewed, one reconciliation at a time, and can be rolled back.',
]

const box = 'flex flex-col gap-2 border-t border-border/70 px-4 py-3'
const label = 'text-xs font-semibold tracking-wide text-muted-foreground uppercase'

export function ControlledOwnershipSection({ onOpenReconciliation }: { onOpenReconciliation?: () => void }) {
  const [view, setView] = useState<ControlledOwnershipView | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [reason, setReason] = useState('')
  const [newKey, setNewKey] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  const load = useCallback((signal?: AbortSignal) => {
    getControlledOwnership(signal)
      .then((v) => {
        setView(v)
        setDraft(draftOf(v))
      })
      .catch((e) => !signal?.aborted && setError(errorText(e, "Couldn't read the Controlled Ownership configuration.")))
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    load(controller.signal)
    return () => controller.abort()
  }, [load])

  const changed = useMemo(() => Boolean(view && draft && JSON.stringify(draftOf(view)) !== JSON.stringify(draft)), [view, draft])
  useUnsavedChanges('controlled-ownership', 'Controlled Ownership', changed)

  if (!view || !draft) {
    return error ? (
      <p className="text-xs text-destructive" role="alert">{error}</p>
    ) : (
      <LoadingRows rows={4} />
    )
  }

  const can = view.canChange && !busy
  const set = (p: Partial<Draft>) => setDraft({ ...draft, ...p })
  const toggle = (list: string[], value: string, on: boolean) => (on ? [...list.filter((x) => x !== value), value] : list.filter((x) => x !== value))
  const known = new Map(view.included.map((i) => [i.key, i]))
  const knownExempt = new Map(view.exempt.map((e) => [e.key, e]))
  const minReason = view.minReason
  const off = draft.mode === 'off'
  const scoped = draft.mode === 'new' || draft.mode === 'adopt'

  const save = async () => {
    setBusy(true)
    setError(null)
    setMessage(null)
    try {
      const next = await saveControlledOwnership({ ...draft, reason: reason.trim() })
      setView(next)
      setDraft(draftOf(next))
      setReason('')
      setMessage(`Saved as version ${next.version ?? ''}. No existing workspace was converted.`)
    } catch (e) {
      setError(errorText(e, "Couldn't save the Controlled Ownership configuration."))
    } finally {
      setBusy(false)
    }
  }
  const discard = () => {
    setDraft(draftOf(view))
    setReason('')
    setNewKey('')
    setError(null)
  }
  const addIncluded = () => {
    const k = newKey.trim()
    if (!k || draft.included.some((x) => x.toLowerCase() === k.toLowerCase())) return
    set({ included: [...draft.included, k] })
    setNewKey('')
  }

  return (
    <section className="flex flex-col rounded-lg border border-border/70 bg-card shadow-xs" aria-label="Controlled Ownership" data-testid="controlled-ownership">
      <header className="flex flex-col gap-1 px-4 pt-3 pb-2">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-base font-semibold text-foreground">Controlled Ownership</h2>
          <ToneBadge tone={off ? 'neutral' : 'success'}>
            {view.options.modes.find((m) => m.value === view.mode)?.label ?? view.mode}
          </ToneBadge>
          {!view.saved && <ToneBadge tone="warning">Not saved yet</ToneBadge>}
        </div>
        <p className="text-xs text-muted-foreground">
          Which workspaces have the Technical Owner as their only Microsoft 365 owner, with Business Owners as members.
          {view.version ? ` Version ${view.version}${view.updatedBy ? `, by ${shortUpn(view.updatedBy)} ${formatWhen(view.updatedAt)}` : ''}.` : ''}
        </p>
      </header>

      <div className="mx-4 mb-3 rounded-md border border-primary/30 bg-primary/5 px-3 py-2 text-xs text-foreground" data-testid="controlled-no-conversion">
        Saving never converts an existing workspace. Existing workspaces become controlled only through a previewed
        reconciliation on Ownership Reconciliation, and stop only through its rollback. Whether a new request is
        controlled is decided when it is submitted.
      </div>

      <div className={box} data-testid="controlled-deployment">
        <span className={label}>Deployment</span>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-1 text-sm">
          <span>
            Ownership model: <strong className="font-medium">{view.deployment.model}</strong>
          </span>
          <span>
            Technical Owner:{' '}
            {view.deployment.technicalOwners > 0 ? (
              <ToneBadge tone="success">Configured</ToneBadge>
            ) : (
              <ToneBadge tone="warning">Not configured</ToneBadge>
            )}
          </span>
          <span>
            Controlled today: <strong className="font-medium" data-testid="controlled-count">{view.controlled.length}</strong>{' '}
            {view.controlled.length === 1 ? 'workspace' : 'workspaces'}
          </span>
        </div>
        <p className="text-xs text-muted-foreground">{view.deployment.note}</p>
        {!view.deployment.configured && (
          <p className="text-xs text-warning-foreground">
            Controlled Ownership isn’t configured on this deployment, so nothing here takes effect until it is.
          </p>
        )}
      </div>

      <fieldset className={box} disabled={!can}>
        <legend className="sr-only">Mode</legend>
        <span className={label}>Mode</span>
        <div className="grid grid-cols-1 gap-2 lg:grid-cols-2" role="radiogroup" aria-label="Controlled Ownership mode">
          {view.options.modes.map((m) => (
            <label
              key={m.value}
              className={cn(
                'flex cursor-pointer gap-2 rounded-md border p-2.5 text-xs',
                draft.mode === m.value ? 'border-primary bg-primary/5' : 'border-border/70 hover:bg-muted/50',
              )}
            >
              <input
                type="radio"
                name="controlled-mode"
                value={m.value}
                checked={draft.mode === m.value}
                onChange={() => set({ mode: m.value as ControlledMode })}
                className="mt-0.5 accent-[var(--primary)]"
                data-testid={`controlled-mode-${m.value}`}
              />
              <span className="flex flex-col gap-0.5">
                <span className="text-sm font-medium text-foreground">{m.label}</span>
                <span className="text-muted-foreground">{m.description}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className={box}>
        <span className={cn(label, 'flex items-center gap-1')}>
          Workspace templates
          <InfoTip label="About templates">
            Used by New workspaces and New and adopted. Only templates already piloted can be switched on; the others need their own
            Controlled Ownership pilot first.
          </InfoTip>
        </span>
        <div className="flex flex-wrap gap-x-5 gap-y-2" data-testid="controlled-templates">
          {view.options.templates.map((t) => (
            <label key={t.value} className={cn('flex items-center gap-2 text-sm', !t.piloted && 'text-muted-foreground')}>
              <Checkbox
                checked={draft.templates.includes(t.value)}
                disabled={!can || !t.piloted}
                onCheckedChange={(on) => set({ templates: toggle(draft.templates, t.value, on === true) })}
                aria-label={t.value}
              />
              {t.value}
              {!t.piloted && <span className="text-xs">(needs its own pilot)</span>}
            </label>
          ))}
        </div>
      </div>

      <div className={box}>
        <span className={cn(label, 'flex items-center gap-1')}>
          Divisions
          <InfoTip label="About divisions">None chosen: every division. Used by New workspaces and New and adopted.</InfoTip>
        </span>
        <div className="flex flex-wrap gap-1.5" data-testid="controlled-divisions">
          {view.options.divisions.map((d) => {
            const on = draft.divisions.includes(d.code)
            return (
              <button
                key={d.code}
                type="button"
                disabled={!can}
                aria-pressed={on}
                title={d.name}
                onClick={() => set({ divisions: toggle(draft.divisions, d.code, !on) })}
                className={cn(
                  'rounded-full border px-2.5 py-0.5 text-xs transition-colors disabled:opacity-60',
                  on ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-background text-foreground hover:bg-muted',
                )}
              >
                {d.code}
              </button>
            )
          })}
        </div>
        <p className="text-xs text-muted-foreground">
          {draft.divisions.length ? `${draft.divisions.length} chosen.` : 'Every division.'}
          {!scoped && ' Not used by the current mode.'}
        </p>
      </div>

      <div className={box}>
        <span className={cn(label, 'flex items-center gap-1')}>
          Included workspaces
          <InfoTip label="About included workspaces">
            By workspace name or id. A new request with one of these names is created controlled; an existing one may be adopted
            on Ownership Reconciliation. Including a workspace here does not convert it.
          </InfoTip>
        </span>
        {draft.included.length === 0 ? (
          <p className="text-xs text-muted-foreground">None.</p>
        ) : (
          <ul className="flex flex-col gap-1" data-testid="controlled-included">
            {draft.included.map((k) => {
              const ref = known.get(k)
              return (
                <li key={k} className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="font-medium">{ref?.name ?? k}</span>
                  {ref?.controlled ? (
                    <ToneBadge tone="success">Controlled</ToneBadge>
                  ) : ref?.exists ? (
                    <ToneBadge tone="neutral">Not yet adopted</ToneBadge>
                  ) : ref ? (
                    <ToneBadge tone="neutral">Not created yet</ToneBadge>
                  ) : (
                    <ToneBadge tone="info">New</ToneBadge>
                  )}
                  <Button size="sm" variant="ghost" className="h-7 px-2" disabled={!can} aria-label={`Remove ${ref?.name ?? k}`}
                    onClick={() => set({ included: draft.included.filter((x) => x !== k) })}>
                    <Trash2 className="size-3.5" />
                  </Button>
                </li>
              )
            })}
          </ul>
        )}
        <span className="flex flex-wrap items-center gap-2">
          <Input
            className="h-8 w-72 text-xs"
            value={newKey}
            disabled={!can}
            onChange={(e) => setNewKey(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && addIncluded()}
            placeholder="Workspace name, e.g. IT-ProjectOrion-CONF"
            aria-label="Workspace to include"
            data-testid="controlled-include-input"
          />
          <Button size="sm" variant="outline" disabled={!can || !newKey.trim()} onClick={addIncluded}>
            <Plus className="size-4" /> Include
          </Button>
        </span>
        <p className="text-xs text-muted-foreground">Removing a controlled workspace from this list doesn’t release it: it stays controlled until rolled back.</p>
      </div>

      <div className={box}>
        <span className={cn(label, 'flex items-center gap-1')}>
          Exempt workspaces
          <InfoTip label="About exemptions">
            Never controlled or adopted while the exemption lasts. Each needs a reason, who approved it and an expiry date. A workspace
            already controlled can’t be exempted: roll it back first.
          </InfoTip>
        </span>
        {draft.exempt.length === 0 && <p className="text-xs text-muted-foreground">None.</p>}
        {draft.exempt.map((e, i) => {
          const patch = (p: Partial<Draft['exempt'][number]>) => set({ exempt: draft.exempt.map((x, j) => (j === i ? { ...x, ...p } : x)) })
          const saved = knownExempt.get(e.workspace)
          return (
            <div key={i} className="grid grid-cols-1 items-center gap-2 rounded-md border border-border/60 p-2 text-xs md:grid-cols-[1.2fr_1.6fr_1fr_9rem_auto]" data-testid="controlled-exemption">
              <Input className="h-8 text-xs" value={e.workspace} disabled={!can} onChange={(ev) => patch({ workspace: ev.target.value })} placeholder="Workspace name" aria-label="Exempt workspace" />
              <Input className="h-8 text-xs" value={e.reason} disabled={!can} onChange={(ev) => patch({ reason: ev.target.value })} placeholder={`Reason (at least ${minReason} characters)`} aria-label="Exemption reason" />
              <Input className="h-8 text-xs" value={e.approver} disabled={!can} onChange={(ev) => patch({ approver: ev.target.value })} placeholder="Approved by" aria-label="Exemption approver" />
              <Input className="h-8 text-xs" type="date" value={e.expires} disabled={!can} onChange={(ev) => patch({ expires: ev.target.value })} aria-label="Exemption expires" />
              <span className="flex items-center gap-1">
                {saved && !saved.active && <ToneBadge tone="warning">Expired</ToneBadge>}
                <Button size="sm" variant="ghost" className="h-7 px-2" disabled={!can} aria-label="Remove exemption"
                  onClick={() => set({ exempt: draft.exempt.filter((_, j) => j !== i) })}>
                  <Trash2 className="size-3.5" />
                </Button>
              </span>
            </div>
          )
        })}
        <Button size="sm" variant="outline" className="self-start" disabled={!can}
          onClick={() => set({ exempt: [...draft.exempt, { workspace: '', reason: '', approver: '', expires: '' }] })}>
          <Plus className="size-4" /> Add exemption
        </Button>
      </div>

      <div className={box}>
        <label className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span className="flex items-center gap-1">
            Adoption batch size
            <InfoTip label="About the batch size">
              The most existing workspaces Ownership Reconciliation offers to adopt at a time (1 to {view.options.maxBatch}). Each is still
              previewed and adopted separately.
            </InfoTip>
          </span>
          <Input
            type="number"
            min={1}
            max={view.options.maxBatch}
            className="h-8 w-24 text-xs"
            value={draft.batchSize}
            disabled={!can}
            onChange={(e) => set({ batchSize: Number(e.target.value) })}
            aria-label="Adoption batch size"
            data-testid="controlled-batch-size"
          />
        </label>
      </div>

      <div className={box} data-testid="controlled-mandatory">
        <span className={label}>Always applies (not configurable)</span>
        <ul className="list-disc pl-5 text-xs text-muted-foreground">
          {MANDATORY.map((m) => (
            <li key={m}>{m}</li>
          ))}
        </ul>
        {onOpenReconciliation && (
          <Button size="sm" variant="outline" className="self-start" onClick={onOpenReconciliation} data-testid="controlled-open-reconciliation">
            <ExternalLink className="size-4" /> Open Ownership Reconciliation
          </Button>
        )}
      </div>

      {view.controlled.length > 0 && (
        <details className="border-t border-border/70 px-4 py-2.5 text-xs text-muted-foreground">
          <summary className="cursor-pointer text-primary">Controlled today ({view.controlled.length})</summary>
          <ul className="mt-1.5 flex flex-col gap-0.5" data-testid="controlled-list">
            {view.controlled.map((c) => (
              <li key={c.workspaceId}>
                {c.name}
                {c.type ? ` · ${c.type}` : ''}
              </li>
            ))}
          </ul>
        </details>
      )}

      {view.canChange && (
        <div className="flex flex-col gap-2 border-t border-border/70 px-4 py-3">
          {error && <p className="text-xs text-destructive" role="alert">{error}</p>}
          {message && !changed && <p className="text-xs text-success" role="status" data-testid="controlled-saved">{message}</p>}
          <Textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            rows={2}
            maxLength={500}
            disabled={!changed || busy}
            aria-label="Reason for changing Controlled Ownership"
            placeholder={`Why (at least ${minReason} characters)`}
            data-testid="controlled-reason"
          />
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button variant="outline" size="sm" disabled={!changed || busy} onClick={discard} data-testid="section-discard">
              Discard
            </Button>
            <Button size="sm" disabled={!changed || busy || reason.trim().length < minReason} onClick={() => void save()} data-testid="controlled-save">
              Save
            </Button>
          </div>
        </div>
      )}

      {view.history.length > 0 && (
        <details className="border-t border-border/70 px-4 py-2.5 text-xs text-muted-foreground">
          <summary className="flex cursor-pointer items-center gap-1.5 text-primary">
            <History className="size-3.5" aria-hidden /> History ({view.history.length})
          </summary>
          <ol className="mt-1.5 flex flex-col gap-1.5">
            {view.history.map((h) => (
              <li key={h.version} className="break-words">
                Version {h.version} · {formatWhen(h.at)} · {shortUpn(h.by)}: {h.reason}
                <span className="block">{h.summary}</span>
              </li>
            ))}
          </ol>
        </details>
      )}
    </section>
  )
}
