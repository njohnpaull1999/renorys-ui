'use client'

/**
 * Settings › Controlled Ownership (Service Administrators). Shows the saved configuration, never
 * illustrative values, and changes it with a reason (GET/PUT /governance/controlled-ownership).
 *
 * Saving changes which workspaces may be controlled from now on. It never converts an existing
 * workspace: an existing one becomes controlled only through a previewed reconciliation on Ownership
 * Reconciliation, and stops only through its rollback. Whether a new request is controlled is settled
 * when it is submitted. The business model and the Technical Owner identities stay deployment settings.
 *
 * Before saving, the impact of exactly the draft is previewed (POST …/preview); Save sends the preview's
 * fingerprint, and the service refuses a draft that changed after it was previewed. Existing workspaces are
 * chosen from a searchable picker. If the configuration can't be read, the page says so: the service then
 * refuses decisions that depend on it rather than acting as if Controlled Ownership were off.
 */

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Combobox } from '@base-ui/react/combobox'
import { AlertTriangle, ExternalLink, History, Plus, ScanSearch, Trash2 } from 'lucide-react'

import {
  getControlledOwnership,
  previewControlledOwnership,
  saveControlledOwnership,
  type ControlledMode,
  type ControlledOwnershipChange,
  type ControlledOwnershipImpact,
  type ControlledOwnershipView,
  type ControlledPickable,
} from '@/lib/api/governance'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { ToneBadge } from '@/components/shared/status'
import { PrincipalPicker } from '@/components/workspace/principal-picker'
import { InfoTip, LoadingRows, errorText, formatWhen, shortUpn } from '@/components/shared/governance/kit-page'
import { useUnsavedChanges } from '@/lib/unsaved-guard'
import { cn } from '@/lib/utils'

type Draft = Omit<ControlledOwnershipChange, 'reason' | 'fingerprint'>

function draftOf(v: ControlledOwnershipView): Draft {
  return {
    mode: v.mode,
    templates: [...v.templates],
    allDivisions: v.allDivisions,
    divisions: [...v.divisions],
    // Existing workspaces by id (the picker); names only for workspaces not requested yet.
    included: v.included.map((i) => i.workspaceId ?? i.key),
    exempt: v.exempt.map((e) => ({ workspace: e.workspaceId ?? e.key, reason: e.reason ?? '', approver: e.approver ?? '', expires: e.expires ?? '' })),
    batchSize: v.batchSize,
  }
}

const MANDATORY = [
  'The Technical Owner is the only Microsoft 365 owner; Business Owners are members.',
  'Business Owners cannot add people through Microsoft 365: access goes through RENORYS approvals.',
  'RENORYS never signs in as the Technical Owner; any sign-in by it raises a security alert.',
  'Adoption of an existing workspace is always previewed, one reconciliation at a time, and can be rolled back.',
  'Information Barriers, creation restrictions and governance approvals still apply, checked separately.',
]

const box = 'flex flex-col gap-2 border-t border-border/70 px-4 py-3'
const label = 'text-xs font-semibold tracking-wide text-muted-foreground uppercase'

/** Searchable list of existing workspaces (from the configuration view: Service Administrators only). */
function WorkspacePicker({
  workspaces,
  onPick,
  disabledReason,
  label: aria,
  placeholder = 'Search workspaces by name, template or division…',
  disabled,
  testId,
}: {
  workspaces: ControlledPickable[]
  onPick: (w: ControlledPickable) => void
  /** Why a workspace can't be chosen here, or null when it can. */
  disabledReason: (w: ControlledPickable) => string | null
  label: string
  placeholder?: string
  disabled?: boolean
  testId?: string
}) {
  const [query, setQuery] = useState('')
  const items = useMemo(() => {
    const q = query.trim().toLowerCase()
    const hit = (w: ControlledPickable) => !q || [w.name, w.type, w.division].some((v) => (v ?? '').toLowerCase().includes(q))
    return workspaces.filter(hit).slice(0, 50)
  }, [workspaces, query])
  return (
    <Combobox.Root<ControlledPickable>
      items={items}
      filter={null}
      value={null}
      onValueChange={(w) => {
        if (w) {
          onPick(w)
          setQuery('')
        }
      }}
      inputValue={query}
      onInputValueChange={setQuery}
      itemToStringLabel={(w) => w.name}
      isItemEqualToValue={(a, b) => a.workspaceId === b.workspaceId}
      disabled={disabled}
    >
      <Combobox.Input
        placeholder={placeholder}
        aria-label={aria}
        data-testid={testId}
        className="h-8 w-full max-w-md min-w-0 rounded-lg border border-input bg-background px-2.5 py-1 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60"
      />
      <Combobox.Portal>
        <Combobox.Positioner sideOffset={4} className="isolate z-50 outline-none">
          <Combobox.Popup className="max-h-72 w-(--anchor-width) min-w-72 overflow-y-auto rounded-lg bg-popover p-1 text-popover-foreground shadow-md ring-1 ring-foreground/10">
            <Combobox.Empty className="px-2 py-1.5 text-sm text-muted-foreground empty:hidden">No workspace matches.</Combobox.Empty>
            <Combobox.List>
              {(w: ControlledPickable) => {
                const why = disabledReason(w)
                return (
                  <Combobox.Item
                    key={w.workspaceId}
                    value={w}
                    disabled={why !== null}
                    data-testid="workspace-option"
                    className="flex cursor-default items-center gap-2 rounded-md px-2 py-1.5 text-sm outline-none select-none data-disabled:opacity-50 data-highlighted:bg-accent data-highlighted:text-accent-foreground"
                  >
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate font-medium">{w.name}</span>
                      <span className="truncate text-xs text-muted-foreground">{[w.type, w.division].filter(Boolean).join(' · ')}</span>
                    </span>
                    {why && <span className="text-xs text-muted-foreground">{why}</span>}
                  </Combobox.Item>
                )
              }}
            </Combobox.List>
          </Combobox.Popup>
        </Combobox.Positioner>
      </Combobox.Portal>
    </Combobox.Root>
  )
}

export function ControlledOwnershipSection({ onOpenReconciliation }: { onOpenReconciliation?: () => void }) {
  const [view, setView] = useState<ControlledOwnershipView | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [reason, setReason] = useState('')
  const [futureName, setFutureName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [impact, setImpact] = useState<ControlledOwnershipImpact | null>(null)
  /** The draft the impact shown was worked out for. */
  const [impactFor, setImpactFor] = useState<string | null>(null)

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

  const draftKey = draft ? JSON.stringify(draft) : null
  const changed = useMemo(() => Boolean(view && draft && JSON.stringify(draftOf(view)) !== draftKey), [view, draft, draftKey])
  useUnsavedChanges('controlled-ownership', 'Controlled Ownership', changed)
  const previewed = impact !== null && impactFor === draftKey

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
  const byId = new Map(view.options.workspaces.map((w) => [w.workspaceId, w]))
  const byKey = new Map(view.included.map((i) => [i.key, i]))
  const knownExempt = new Map(view.exempt.map((e) => [e.workspaceId ?? e.key, e]))
  const minReason = view.minReason
  const off = draft.mode === 'off'
  const scoped = draft.mode === 'new' || draft.mode === 'adopt'
  const exemptIds = new Set(draft.exempt.map((e) => e.workspace))
  const includedIds = new Set(draft.included)
  const problem = view.status.unavailable || view.status.readError || (view.status.state === 'stale' ? view.status.error : null)

  const runPreview = async () => {
    setBusy(true)
    setError(null)
    try {
      setImpact(await previewControlledOwnership(draft))
      setImpactFor(draftKey)
    } catch (e) {
      setImpact(null)
      setError(errorText(e, "Couldn't work out the impact of this change."))
    } finally {
      setBusy(false)
    }
  }
  const save = async () => {
    if (!previewed || !impact) return
    setBusy(true)
    setError(null)
    setMessage(null)
    try {
      const next = await saveControlledOwnership({ ...draft, reason: reason.trim(), fingerprint: impact.fingerprint })
      setView(next)
      setDraft(draftOf(next))
      setReason('')
      setImpact(null)
      setImpactFor(null)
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
    setFutureName('')
    setImpact(null)
    setImpactFor(null)
    setError(null)
  }
  const addFuture = () => {
    const k = futureName.trim()
    if (!k || draft.included.some((x) => x.toLowerCase() === k.toLowerCase())) return
    set({ included: [...draft.included, k] })
    setFutureName('')
  }
  const nameOf = (key: string) => byId.get(key)?.name ?? byKey.get(key)?.name ?? key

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

      {problem && (
        <div className="mx-4 mb-3 flex gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-foreground" role="alert" data-testid="controlled-status-problem">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden />
          <span>
            <strong className="font-medium">{view.status.state === 'stale' ? 'The configuration can’t be refreshed.' : 'The configuration can’t be read.'}</strong>{' '}
            {problem}{' '}
            {view.status.state === 'stale'
              ? 'The last configuration read stays in force for up to ten minutes; after that, decisions that depend on it are refused.'
              : 'Until it can be read, new workspace requests and adoptions that depend on it are refused, not created as native workspaces. Workspaces already controlled stay protected. Saving a configuration here replaces it.'}
          </span>
        </div>
      )}

      <div className="mx-4 mb-3 rounded-md border border-primary/30 bg-primary/5 px-3 py-2 text-xs text-foreground" data-testid="controlled-no-conversion">
        Saving never converts an existing workspace. Existing workspaces keep their current ownership until each is adopted
        through a previewed reconciliation on Ownership Reconciliation, and stop being controlled only through its rollback.
        Whether a new request is controlled is decided when it is submitted.
      </div>

      <div className={box} data-testid="controlled-deployment">
        <span className={label}>Deployment</span>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-1 text-sm">
          <span>
            Ownership model: <strong className="font-medium">{view.deployment.model}</strong>
          </span>
          <span>
            Technical Owner:{' '}
            {view.deployment.technicalOwners > 0 ? <ToneBadge tone="success">Configured</ToneBadge> : <ToneBadge tone="warning">Not configured</ToneBadge>}
          </span>
          <span>
            Controlled today: <strong className="font-medium" data-testid="controlled-count">{view.controlled.length}</strong>{' '}
            {view.controlled.length === 1 ? 'workspace' : 'workspaces'}
          </span>
        </div>
        <p className="text-xs text-muted-foreground">{view.deployment.note}</p>
        {!view.deployment.configured && (
          <p className="text-xs text-warning-foreground">Controlled Ownership isn’t configured on this deployment, so nothing here takes effect until it is.</p>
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

      <fieldset className={box} disabled={!can}>
        <legend className="sr-only">Divisions</legend>
        <span className={cn(label, 'flex items-center gap-1')}>
          Divisions
          <InfoTip label="About divisions">Used by New workspaces and New and adopted. All divisions includes divisions added later.</InfoTip>
        </span>
        <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm" role="radiogroup" aria-label="Divisions">
          <label className="flex items-center gap-2">
            <input
              type="radio"
              name="controlled-divisions"
              checked={draft.allDivisions}
              onChange={() => set({ allDivisions: true, divisions: [] })}
              className="accent-[var(--primary)]"
              data-testid="controlled-all-divisions"
            />
            <span>
              <span className="font-medium">All divisions</span>
              <span className="text-xs text-muted-foreground"> · including divisions added later</span>
            </span>
          </label>
          <label className="flex items-center gap-2">
            <input
              type="radio"
              name="controlled-divisions"
              checked={!draft.allDivisions}
              onChange={() => set({ allDivisions: false })}
              className="accent-[var(--primary)]"
              data-testid="controlled-chosen-divisions"
            />
            <span className="font-medium">Chosen divisions</span>
          </label>
        </div>
        {!draft.allDivisions && (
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
        )}
        <p className="text-xs text-muted-foreground">
          {draft.allDivisions ? 'Every division, now and in future.' : draft.divisions.length ? `${draft.divisions.length} chosen.` : 'Choose at least one division.'}
          {!scoped && ' Not used by the current mode.'}
        </p>
      </fieldset>

      <div className={box}>
        <span className={cn(label, 'flex items-center gap-1')}>
          Included workspaces
          <InfoTip label="About included workspaces">
            An existing workspace included here may be adopted on Ownership Reconciliation; including it does not convert it. A name for a
            workspace not requested yet makes that new request controlled.
          </InfoTip>
        </span>
        {draft.included.length === 0 ? (
          <p className="text-xs text-muted-foreground">None.</p>
        ) : (
          <ul className="flex flex-col gap-1" data-testid="controlled-included">
            {draft.included.map((k) => {
              const ws = byId.get(k)
              return (
                <li key={k} className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="font-medium">{nameOf(k)}</span>
                  {ws && <span className="text-xs text-muted-foreground">{[ws.type, ws.division].filter(Boolean).join(' · ')}</span>}
                  {ws?.controlled ? (
                    <ToneBadge tone="success">Controlled</ToneBadge>
                  ) : ws ? (
                    <ToneBadge tone="neutral">Not yet adopted</ToneBadge>
                  ) : (
                    <ToneBadge tone="info">Not requested yet</ToneBadge>
                  )}
                  <Button size="sm" variant="ghost" className="h-7 px-2" disabled={!can} aria-label={`Remove ${nameOf(k)}`}
                    onClick={() => set({ included: draft.included.filter((x) => x !== k) })}>
                    <Trash2 className="size-3.5" />
                  </Button>
                </li>
              )
            })}
          </ul>
        )}
        <WorkspacePicker
          workspaces={view.options.workspaces}
          label="Existing workspace to include"
          disabled={!can}
          testId="controlled-include-picker"
          disabledReason={(w) => (includedIds.has(w.workspaceId) ? 'Included' : exemptIds.has(w.workspaceId) ? 'Exempt' : null)}
          onPick={(w) => set({ included: [...draft.included, w.workspaceId] })}
        />
        <details className="text-xs text-muted-foreground">
          <summary className="cursor-pointer text-primary">A workspace not requested yet</summary>
          <span className="mt-1.5 flex flex-wrap items-center gap-2">
            <Input
              className="h-8 w-72 text-xs"
              value={futureName}
              disabled={!can}
              onChange={(e) => setFutureName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && addFuture()}
              placeholder="The name it will be requested with"
              aria-label="Name of a workspace not requested yet"
            />
            <Button size="sm" variant="outline" disabled={!can || !futureName.trim()} onClick={addFuture}>
              <Plus className="size-4" /> Include
            </Button>
          </span>
        </details>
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
          const ws = byId.get(e.workspace)
          return (
            <div key={`${e.workspace}-${i}`} className="grid grid-cols-1 items-center gap-2 rounded-md border border-border/60 p-2 text-xs md:grid-cols-[1.2fr_1.6fr_1.2fr_9rem_auto]" data-testid="controlled-exemption">
              <span className="flex min-w-0 flex-col">
                <span className="truncate text-sm font-medium">{nameOf(e.workspace)}</span>
                {ws && <span className="truncate text-muted-foreground">{[ws.type, ws.division].filter(Boolean).join(' · ')}</span>}
              </span>
              <Input className="h-8 text-xs" value={e.reason} disabled={!can} onChange={(ev) => patch({ reason: ev.target.value })} placeholder={`Reason (at least ${minReason} characters)`} aria-label="Exemption reason" />
              {e.approver ? (
                <span className="flex items-center gap-1">
                  <span className="truncate" title={e.approver}>Approved by {e.approver}</span>
                  <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" disabled={!can} onClick={() => patch({ approver: '' })}>Change</Button>
                </span>
              ) : (
                <PrincipalPicker
                  value={null}
                  kinds={['user']}
                  internalOnly
                  label="Who approved the exemption"
                  placeholder="Who approved it…"
                  onChange={(p) => p && patch({ approver: p.email ?? p.displayName })}
                />
              )}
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
        <WorkspacePicker
          workspaces={view.options.workspaces}
          label="Workspace to exempt"
          placeholder="Search for a workspace to exempt…"
          disabled={!can}
          testId="controlled-exempt-picker"
          disabledReason={(w) =>
            w.controlled ? 'Controlled: roll back first' : exemptIds.has(w.workspaceId) ? 'Exempt' : includedIds.has(w.workspaceId) ? 'Included' : null
          }
          onPick={(w) => set({ exempt: [...draft.exempt, { workspace: w.workspaceId, reason: '', approver: '', expires: '' }] })}
        />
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
          {changed && previewed && impact && <ImpactPanel impact={impact} />}
          {changed && !previewed && (
            <p className="text-xs text-muted-foreground" data-testid="controlled-preview-needed">
              {impact ? 'The draft changed since the last preview. ' : ''}Preview the impact before saving.
            </p>
          )}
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
            <Button variant="outline" size="sm" disabled={!changed || busy} onClick={() => void runPreview()} data-testid="controlled-preview">
              <ScanSearch className="size-4" /> Preview impact
            </Button>
            <Button size="sm" disabled={!changed || busy || !previewed || reason.trim().length < minReason} onClick={() => void save()} data-testid="controlled-save">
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

/** What saving the draft would change, as the service worked it out. */
function ImpactPanel({ impact }: { impact: ControlledOwnershipImpact }) {
  const list = (rows: { workspaceId: string; name: string; type: string | null; division: string | null }[], total: number) =>
    rows.length ? (
      <ul className="mt-1 flex flex-col gap-0.5 pl-4">
        {rows.slice(0, 10).map((r) => (
          <li key={r.workspaceId}>
            {r.name}
            <span className="text-muted-foreground">{[r.type, r.division].filter(Boolean).length ? ` · ${[r.type, r.division].filter(Boolean).join(' · ')}` : ''}</span>
          </li>
        ))}
        {total > 10 && <li className="text-muted-foreground">and {total - 10} more</li>}
      </ul>
    ) : null
  const r = impact.recent
  return (
    <div className="flex flex-col gap-2 rounded-md border border-border/70 bg-muted/40 p-3 text-xs" data-testid="controlled-impact">
      <span className="text-sm font-semibold text-foreground">Impact of this change</span>
      {!impact.deploymentApplies && (
        <p className="text-warning-foreground">The deployment’s ownership model is native, so nothing here takes effect until Controlled Ownership is configured.</p>
      )}
      <ul className="flex flex-col gap-1.5 text-foreground">
        <li data-testid="impact-converted">
          <strong className="font-medium">{impact.converted}</strong> existing workspaces converted. Existing workspaces keep their current
          ownership until adopted on Ownership Reconciliation.
        </li>
        <li data-testid="impact-new-rule">{impact.newRule}</li>
        <li>
          <strong className="font-medium">{impact.stayControlled.length}</strong> controlled {impact.stayControlled.length === 1 ? 'workspace stays' : 'workspaces stay'} controlled.
        </li>
        <li data-testid="impact-recent">
          Of the {r.total} requests submitted in the last {r.days} days, <strong className="font-medium">{r.controlledAfter}</strong> would have
          been created controlled{r.beforeKnown ? ` (with the saved configuration: ${r.controlledBefore})` : ''}.
          {Object.keys(r.byTemplate).length > 0 && ` ${Object.entries(r.byTemplate).map(([t, n]) => `${t}: ${n}`).join(' · ')}.`}
        </li>
        <li>
          <strong className="font-medium">{impact.pending.total}</strong> open {impact.pending.total === 1 ? 'request keeps' : 'requests keep'} the decision
          recorded when submitted ({impact.pending.decidedControlled} controlled).
        </li>
        <li data-testid="impact-adoptable">
          <strong className="font-medium">{impact.newlyAdoptableCount}</strong> existing {impact.newlyAdoptableCount === 1 ? 'workspace becomes' : 'workspaces become'} adoptable
          {impact.noLongerAdoptableCount ? `; ${impact.noLongerAdoptableCount} stop being adoptable` : ''}. Adoption is never automatic.
          {list(impact.newlyAdoptable, impact.newlyAdoptableCount)}
          {impact.noLongerAdoptableCount > 0 && list(impact.noLongerAdoptable, impact.noLongerAdoptableCount)}
        </li>
        {impact.unknownIncluded.length > 0 && <li>Included but not requested yet: {impact.unknownIncluded.join(', ')}.</li>}
        {impact.unknownExempt.length > 0 && <li className="text-warning-foreground">Exempt but not found: {impact.unknownExempt.join(', ')}.</li>}
      </ul>
    </div>
  )
}
