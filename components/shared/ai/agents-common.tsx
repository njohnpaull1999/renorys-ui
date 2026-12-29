'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { CheckCircle2, Circle, Info, Loader2, Plus, X } from 'lucide-react'

import { cn } from '@/lib/utils'
import {
  directorySearchNote,
  matchesPerson,
  mergePeople,
  rememberedPerson,
  useDirectorySearch,
} from '@/hooks/use-directory-search'
import { ApiError, getDivisions, getUsers, listWorkspaces } from '@/lib/api/client'
import type { ApiWorkspace, Division, Principal } from '@/lib/api/types'
import {
  AUDIENCES,
  CLASSIFICATIONS,
  KNOWLEDGE_KINDS,
  knowledgeKindLabel,
  organisationBlocker,
  type AgentAudience,
  type AgentStatus,
  type Classification,
  type KnowledgeKind,
  type NewKnowledgeSource,
  type ProvisioningStep,
} from '@/lib/api/agents'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import type { Tone } from '@/components/shared/status'

/** Shared building blocks for the AI & Agents pages (agents-*.tsx). */

export const STATUS_TONE: Record<AgentStatus, Tone> = {
  Active: 'success',
  Provisioning: 'info',
  Draft: 'neutral',
  Disabled: 'danger',
  'Review Required': 'governance',
}

export const STATUS_HINT: Record<AgentStatus, string> = {
  Active: 'Published and available to its audience.',
  Provisioning: 'Being set up (simulated Copilot Studio publish).',
  Draft: 'Saved but not published. Publish it from Manage Agents.',
  Disabled: 'Turned off by an owner; its audience cannot use it.',
  'Review Required': 'The 180-day governance review is overdue. An owner must run a review.',
}

export const CLASSIFICATION_HINT: Record<Classification, string> = {
  Internal: 'Everyday internal content.',
  Confidential: 'Business-sensitive content for a limited group.',
  'Strictly Confidential': 'Highly sensitive; cannot have an organisation-wide audience.',
  'External Limited': 'Required when the agent shares with external users, and only then.',
}

export const selectClass =
  'h-9 w-full rounded-lg border border-input bg-card px-3 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-60'

export function errorText(e: unknown): string {
  return e instanceof ApiError ? e.message : e instanceof Error ? e.message : String(e)
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—'
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—'
  return new Date(iso).toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

/** People (for owner pickers and display names) and divisions, loaded once per page. */
export function useDirectory() {
  const [people, setPeople] = useState<Principal[]>([])
  // Taxonomy is the only source of divisions: nothing hard-coded to fall back on.
  const [divisions, setDivisions] = useState<Division[]>([])
  useEffect(() => {
    getUsers().then(setPeople).catch(() => undefined)
    getDivisions()
      .then((d) => d.length && setDivisions(d))
      .catch(() => undefined)
  }, [])
  const nameOf = useCallback(
    (upn: string | null | undefined) =>
      !upn
        ? '—'
        : (people.find((p) => p.upn.toLowerCase() === upn.toLowerCase())?.displayName ??
          rememberedPerson(upn)?.displayName ??
          upn),
    [people],
  )
  const divisionName = useCallback(
    (code: string) => divisions.find((d) => d.code === code)?.name ?? code,
    [divisions],
  )
  return { people, divisions, nameOf, divisionName }
}

export function useWorkspaces() {
  const [workspaces, setWorkspaces] = useState<ApiWorkspace[]>([])
  useEffect(() => {
    listWorkspaces().then(setWorkspaces).catch(() => undefined)
  }, [])
  return workspaces
}

export function Field({
  label,
  hint,
  children,
  className,
}: {
  label: string
  hint?: string
  children: React.ReactNode
  className?: string
}) {
  return (
    <label className={cn('flex flex-col gap-1.5 text-sm font-medium text-foreground', className)}>
      {label}
      {children}
      {hint && <span className="text-xs font-normal text-muted-foreground">{hint}</span>}
    </label>
  )
}

export function PersonSelect({
  value,
  onChange,
  people,
  placeholder = 'Choose a person…',
  exclude,
  title,
  disabled,
}: {
  value: string
  onChange: (upn: string) => void
  people: Principal[]
  placeholder?: string
  exclude?: string[]
  title?: string
  disabled?: boolean
}) {
  // `people` is only the directory's first page: typing searches all of it on the server.
  const [query, setQuery] = useState('')
  const search = useDirectorySearch(query)
  const isValue = (upn: string) => upn.toLowerCase() === value.toLowerCase()
  const skip = (exclude ?? []).map((e) => e.toLowerCase())
  const options = mergePeople(people, search.found)
    .filter((p) => !skip.includes(p.upn.toLowerCase()) || isValue(p.upn))
    .filter(
      (p) =>
        !search.term ||
        isValue(p.upn) ||
        matchesPerson(p, search.term) ||
        search.found.some((f) => f.upn.toLowerCase() === p.upn.toLowerCase()),
    )
  const known = !value || options.some((p) => isValue(p.upn))
  const valueName = value ? rememberedPerson(value)?.displayName : undefined
  const note = directorySearchNote(search, options.filter((p) => !isValue(p.upn)).length)
  return (
    <div className="flex flex-col gap-1">
      <Input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Search the directory by name or email"
        aria-label={`${title ?? placeholder.replace(/…$/, '')}: search the directory`}
        disabled={disabled}
        className="h-9 font-normal"
      />
      <select
        className={selectClass}
        value={value}
        title={title}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="">{placeholder}</option>
        {!known && <option value={value}>{valueName ? `${valueName} (${value})` : value}</option>}
        {options.map((p) => (
          <option key={p.upn} value={p.upn}>
            {p.displayName} ({p.upn})
          </option>
        ))}
      </select>
      {note && (
        <span className="text-xs font-normal text-muted-foreground" aria-live="polite">
          {note}
        </span>
      )}
    </div>
  )
}

/** Several people: chips plus a picker that adds one at a time. */
export function PeoplePicker({
  value,
  onChange,
  people,
  nameOf,
}: {
  value: string[]
  onChange: (upns: string[]) => void
  people: Principal[]
  nameOf: (upn: string) => string
}) {
  return (
    <div className="flex flex-col gap-2">
      {value.length > 0 && (
        <ul className="flex flex-wrap gap-1.5">
          {value.map((upn) => (
            <li
              key={upn}
              className="flex items-center gap-1 rounded-full border border-border bg-muted/50 py-0.5 pr-1 pl-2.5 text-xs"
            >
              {nameOf(upn)}
              <Button
                size="icon-xs"
                variant="ghost"
                title={`Remove ${nameOf(upn)}`}
                aria-label={`Remove ${nameOf(upn)}`}
                onClick={() => onChange(value.filter((v) => v !== upn))}
              >
                <X />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <PersonSelect
        value=""
        people={people}
        exclude={value}
        placeholder="Add a person…"
        title="Add someone to the audience"
        onChange={(upn) => upn && onChange([...value, upn])}
      />
    </div>
  )
}

export function YesNo({
  value,
  onChange,
  label,
  disabled,
}: {
  value: boolean
  onChange: (v: boolean) => void
  label: string
  disabled?: boolean
}) {
  return (
    <RadioGroup
      value={value ? 'yes' : 'no'}
      onValueChange={(v) => onChange(v === 'yes')}
      aria-label={label}
      className="flex gap-4"
      disabled={disabled}
    >
      {(['yes', 'no'] as const).map((v) => (
        <label key={v} className="flex cursor-pointer items-center gap-2 text-sm font-normal">
          <RadioGroupItem value={v} />
          {v === 'yes' ? 'Yes' : 'No'}
        </label>
      ))}
    </RadioGroup>
  )
}

/** Audience choice; Organisation is disabled (with the reason) for sensitive agents. */
export function AudienceEditor({
  value,
  onChange,
  people,
  nameOf,
  governance,
}: {
  value: AgentAudience
  onChange: (a: AgentAudience) => void
  people: Principal[]
  nameOf: (upn: string) => string
  governance: { classification: Classification; gdpr: boolean; sensitiveInformation: boolean }
}) {
  const blocker = organisationBlocker(governance)
  return (
    <div className="flex flex-col gap-3">
      <RadioGroup
        value={value.kind}
        onValueChange={(v) => onChange({ kind: v as AgentAudience['kind'], principals: value.principals })}
        aria-label="Audience"
        className="grid grid-cols-1 gap-2 sm:grid-cols-2"
      >
        {AUDIENCES.map((a) => {
          const off = a.id === 'organisation' && !!blocker
          return (
            <label
              key={a.id}
              title={off ? (blocker ?? undefined) : a.hint}
              className={cn(
                'flex items-start gap-3 rounded-lg border px-3 py-2.5 transition-colors',
                off ? 'cursor-not-allowed opacity-60' : 'cursor-pointer',
                value.kind === a.id ? 'border-primary/40 bg-brand-muted/50' : 'border-border/80 hover:bg-muted/40',
              )}
            >
              <RadioGroupItem value={a.id} className="mt-0.5" disabled={off} />
              <span className="flex flex-col gap-0.5">
                <span className="text-sm font-medium text-foreground">{a.label}</span>
                <span className="text-xs text-muted-foreground">{off ? blocker : a.hint}</span>
              </span>
            </label>
          )
        })}
      </RadioGroup>
      {value.kind === 'organisation' && blocker && (
        <Alert variant="destructive">
          <AlertDescription>{blocker} Choose another audience.</AlertDescription>
        </Alert>
      )}
      {value.kind === 'selected' && (
        <Field label="People" hint="Everyone listed can use the agent.">
          <PeoplePicker
            value={value.principals}
            onChange={(principals) => onChange({ kind: 'selected', principals })}
            people={people}
            nameOf={nameOf}
          />
        </Field>
      )}
    </div>
  )
}

export interface GovernanceValue {
  classification: Classification
  gdpr: boolean
  externalSharing: boolean
  sensitiveInformation: boolean
}

/**
 * Classification and the three governance questions. External sharing locks
 * the classification to External Limited (and External Limited is only for
 * agents that share externally), as for workspace guest access.
 */
export function GovernanceEditor({
  value,
  onChange,
  disabled,
}: {
  value: GovernanceValue
  onChange: (v: GovernanceValue) => void
  disabled?: boolean
}) {
  const setExternal = (on: boolean) =>
    onChange({
      ...value,
      externalSharing: on,
      classification: on ? 'External Limited' : value.classification === 'External Limited' ? 'Internal' : value.classification,
    })
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field
        label="External sharing"
        hint="Will people outside the organisation use the agent or see its answers?"
      >
        <YesNo label="External sharing" value={value.externalSharing} onChange={setExternal} disabled={disabled} />
      </Field>
      <Field
        label="Classification"
        hint={
          value.externalSharing
            ? 'Locked to External Limited because the agent shares externally.'
            : CLASSIFICATION_HINT[value.classification]
        }
      >
        <select
          className={selectClass}
          value={value.classification}
          disabled={disabled || value.externalSharing}
          title="Sensitivity classification of the agent and its answers"
          onChange={(e) => onChange({ ...value, classification: e.target.value as Classification })}
        >
          {CLASSIFICATIONS.map((c) => (
            <option key={c} value={c} disabled={c === 'External Limited' && !value.externalSharing}>
              {c}
            </option>
          ))}
        </select>
      </Field>
      <Field label="GDPR personal data" hint="Does the agent process personal data covered by GDPR?">
        <YesNo label="GDPR" value={value.gdpr} onChange={(gdpr) => onChange({ ...value, gdpr })} disabled={disabled} />
      </Field>
      <Field label="Sensitive information" hint="Does the knowledge include sensitive or deal information?">
        <YesNo
          label="Sensitive information"
          value={value.sensitiveInformation}
          onChange={(sensitiveInformation) => onChange({ ...value, sensitiveInformation })}
          disabled={disabled}
        />
      </Field>
    </div>
  )
}

const URL_KINDS: KnowledgeKind[] = ['sharepoint-site', 'library', 'website']

/** Add one knowledge source (or several files) of a chosen kind. */
export function KnowledgeSourceForm({
  workspaces,
  onAdd,
  busy,
}: {
  workspaces: ApiWorkspace[]
  onAdd: (sources: NewKnowledgeSource[]) => void | Promise<unknown>
  busy?: boolean
}) {
  const [kind, setKind] = useState<KnowledgeKind>('sharepoint-site')
  const [label, setLabel] = useState('')
  const [url, setUrl] = useState('')
  const [workspaceId, setWorkspaceId] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)
  const hint = KNOWLEDGE_KINDS.find((k) => k.id === kind)?.hint

  const reset = () => {
    setLabel('')
    setUrl('')
    setWorkspaceId('')
    if (fileRef.current) fileRef.current.value = ''
  }

  const submit = async () => {
    if (kind === 'file') {
      const files = Array.from(fileRef.current?.files ?? [])
      if (!files.length) return
      await onAdd(files.map((f) => ({ kind, label: f.name })))
    } else if (kind === 'workspace') {
      const ws = workspaces.find((w) => w.id === workspaceId)
      if (!ws) return
      await onAdd([{ kind, label: ws.displayName, workspaceId: ws.id, url: ws.siteUrl ?? null }])
    } else {
      const text = label.trim() || url.trim()
      if (!text) return
      await onAdd([{ kind, label: text, url: url.trim() || null }])
    }
    reset()
  }

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-dashed border-border bg-muted/20 p-3">
      <div className="grid gap-3 sm:grid-cols-[12rem_1fr]">
        <Field label="Source type" hint={hint}>
          <select
            className={selectClass}
            value={kind}
            onChange={(e) => {
              setKind(e.target.value as KnowledgeKind)
              reset()
            }}
          >
            {KNOWLEDGE_KINDS.map((k) => (
              <option key={k.id} value={k.id}>
                {k.label}
              </option>
            ))}
          </select>
        </Field>
        {kind === 'file' && (
          <Field label="Files" hint="Only the file names are recorded until upload storage is connected.">
            <input
              ref={fileRef}
              type="file"
              multiple
              className="text-sm file:mr-3 file:rounded-md file:border file:border-border file:bg-card file:px-2.5 file:py-1 file:text-sm"
            />
          </Field>
        )}
        {kind === 'workspace' && (
          <Field label="Workspace" hint="Workspaces governed by RENORYS.">
            <select className={selectClass} value={workspaceId} onChange={(e) => setWorkspaceId(e.target.value)}>
              <option value="">Choose a workspace…</option>
              {workspaces.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.displayName}
                </option>
              ))}
            </select>
          </Field>
        )}
        {(URL_KINDS.includes(kind) || kind === 'dataverse') && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={kind === 'dataverse' ? 'Environment or table' : 'Name'}>
              <Input
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder={kind === 'dataverse' ? 'e.g. Service catalogue' : 'e.g. HR Policies hub'}
              />
            </Field>
            <Field label={kind === 'dataverse' ? 'Environment URL (optional)' : 'URL'}>
              <Input
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder={kind === 'website' ? 'https://…' : 'https://cloudaventa.sharepoint.com/sites/…'}
                inputMode="url"
              />
            </Field>
          </div>
        )}
      </div>
      <div>
        <Button size="sm" variant="outline" onClick={submit} disabled={busy} title="Connect this source to the agent">
          <Plus data-icon="inline-start" />
          Add {knowledgeKindLabel(kind).toLowerCase()}
        </Button>
      </div>
    </div>
  )
}

export function CopilotStudioNotice({ className }: { className?: string }) {
  return (
    <Alert className={className}>
      <Info aria-hidden />
      <AlertTitle>Not created in Microsoft</AlertTitle>
      <AlertDescription>
        The agent is a RENORYS-managed record: governance, ownership, audience and audit are real and stored by
        RENORYS, and its provisioning steps are simulated. For a Copilot Studio agent, build it in Copilot Studio;
        RENORYS discovers agents in its Copilot Studio environments.
      </AlertDescription>
    </Alert>
  )
}

export function ProvisioningTimeline({ steps }: { steps: ProvisioningStep[] }) {
  if (!steps.length) return <p className="text-sm text-muted-foreground">Not provisioned yet (draft).</p>
  return (
    <ol className="flex flex-col gap-2">
      {steps.map((s) => (
        <li key={s.title} className="flex items-center gap-2 text-sm">
          {s.state === 'done' ? (
            <CheckCircle2 className="size-4 text-success" aria-label="Done" />
          ) : s.state === 'running' ? (
            <Loader2 className="size-4 animate-spin text-primary" aria-label="In progress" />
          ) : (
            <Circle className="size-4 text-muted-foreground" aria-label="Pending" />
          )}
          <span className={cn(s.state === 'pending' ? 'text-muted-foreground' : 'text-foreground')}>{s.title}</span>
          {s.completedAt && <span className="ml-auto text-xs text-muted-foreground">{formatDateTime(s.completedAt)}</span>}
        </li>
      ))}
    </ol>
  )
}

export function ErrorAlert({ error }: { error: string | null }) {
  if (!error) return null
  return (
    <Alert variant="destructive">
      <AlertDescription>{error}</AlertDescription>
    </Alert>
  )
}

export function Page({ title, description, action, children }: {
  title: string
  description: string
  action?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <div className="flex w-full flex-1 flex-col gap-4 p-4 md:px-6 md:py-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="text-[26px] leading-8 font-semibold tracking-tight text-foreground">{title}</h1>
          <p className="text-sm text-muted-foreground">{description}</p>
        </div>
        {action && <div className="flex shrink-0 flex-wrap items-center gap-2">{action}</div>}
      </div>
      {children}
    </div>
  )
}
