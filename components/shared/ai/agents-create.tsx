'use client'

import { useEffect, useState } from 'react'
import { ArrowLeft, ArrowRight, Check, Trash2 } from 'lucide-react'

import { cn } from '@/lib/utils'
import { getMe } from '@/lib/api/client'
import {
  CAPABILITIES,
  audienceLabel,
  capabilityLabel,
  createAgent,
  focusAgent,
  getAgent,
  knowledgeKindLabel,
  organisationBlocker,
  type Agent,
  type AgentInput,
  type CapabilityId,
} from '@/lib/api/agents'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { DataSourceBanner } from '@/components/shared/data-source'
import { ToneBadge } from '@/components/shared/status'
import type { Navigate } from '@/components/shared/views'
import {
  AudienceEditor,
  CopilotStudioNotice,
  ErrorAlert,
  Field,
  GovernanceEditor,
  KnowledgeSourceForm,
  Page,
  PersonSelect,
  ProvisioningTimeline,
  STATUS_TONE,
  errorText,
  selectClass,
  useDirectory,
  useWorkspaces,
} from '@/components/shared/ai/agents-common'

const STEPS = [
  { title: 'Agent details', hint: 'Name, purpose, division and the two accountable owners.' },
  { title: 'Knowledge sources', hint: 'What the agent can read to ground its answers.' },
  { title: 'Audience', hint: 'Who can use the agent.' },
  { title: 'Capabilities', hint: 'What the agent is allowed to do.' },
  { title: 'Governance', hint: 'Classification and data-protection answers.' },
  { title: 'Review', hint: 'Check everything, then create the agent.' },
]

const EMPTY: AgentInput = {
  name: '',
  description: '',
  businessPurpose: '',
  division: '',
  primaryOwner: '',
  secondaryOwner: '',
  knowledgeSources: [],
  audience: { kind: 'only-me', principals: [] },
  capabilities: ['answer'],
  classification: 'Internal',
  gdpr: false,
  externalSharing: false,
  sensitiveInformation: false,
}

/** What blocks moving past a step, or null. Mirrors the service rules; the service checks again. */
function stepProblem(step: number, d: AgentInput): string | null {
  if (step === 0) {
    if (!d.name.trim()) return 'Give the agent a name.'
    if (!d.businessPurpose.trim()) return 'Describe the business purpose.'
    if (!d.division) return 'Choose a division.'
    if (!d.primaryOwner || !d.secondaryOwner) return 'Choose a primary and a secondary owner.'
    if (d.primaryOwner.toLowerCase() === d.secondaryOwner.toLowerCase())
      return 'The primary and secondary owner must be different people.'
  }
  if (step === 2 && d.audience.kind === 'selected' && d.audience.principals.length === 0)
    return 'Add at least one person to the audience.'
  if (step === 4 && d.audience.kind === 'organisation') {
    const blocker = organisationBlocker(d)
    if (blocker) return `${blocker} Go back to Audience and choose a narrower one.`
  }
  return null
}

export function CreateAgentPage({ navigate }: { navigate: Navigate }) {
  const [step, setStep] = useState(0)
  const [draft, setDraft] = useState<AgentInput>(EMPTY)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [created, setCreated] = useState<Agent | null>(null)
  const { people, divisions, nameOf, divisionName } = useDirectory()
  const workspaces = useWorkspaces()

  useEffect(() => {
    getMe()
      .then((me) =>
        setDraft((d) => ({
          ...d,
          primaryOwner: d.primaryOwner || me.upn,
          division: d.division || me.divisionCode || '',
        })),
      )
      .catch(() => undefined)
  }, [])

  // Poll the new agent until its simulated provisioning finishes.
  useEffect(() => {
    if (!created || created.status !== 'Provisioning') return
    const t = setTimeout(() => {
      getAgent(created.id).then(setCreated).catch(() => undefined)
    }, 1500)
    return () => clearTimeout(t)
  }, [created])

  const set = (patch: Partial<AgentInput>) => setDraft((d) => ({ ...d, ...patch }))
  const problem = stepProblem(step, draft)

  const submit = async (asDraft: boolean) => {
    for (let i = 0; i < STEPS.length - 1; i++) {
      const p = stepProblem(i, draft)
      if (p) {
        setStep(i)
        setError(p)
        return
      }
    }
    setBusy(true)
    setError(null)
    try {
      setCreated(await createAgent({ ...draft, draft: asDraft }))
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(false)
    }
  }

  if (created) {
    return (
      <Page title="Create agent" description="Your agent has been recorded in Polaris.">
        <div className="flex max-w-2xl flex-col gap-4 rounded-xl border border-border/70 bg-card p-5" data-testid="agent-created">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-lg font-semibold text-foreground">{created.name}</h2>
            <ToneBadge tone={STATUS_TONE[created.status]}>{created.status}</ToneBadge>
          </div>
          <p className="text-sm text-muted-foreground">
            {created.status === 'Draft'
              ? 'Saved as a draft. Publish it from Manage Agents when it is ready.'
              : created.status === 'Provisioning'
                ? 'Provisioning — this takes about ten seconds.'
                : 'Provisioning complete. The agent is active for its audience.'}
          </p>
          <ProvisioningTimeline steps={created.provisioning} />
          <CopilotStudioNotice />
          <div className="flex flex-wrap gap-2">
            <Button
              onClick={() => {
                focusAgent(created.id)
                navigate('ai-manage-agents')
              }}
              title="Open this agent in Manage Agents"
            >
              Manage this agent
            </Button>
            <Button
              variant="outline"
              onClick={() => {
                setCreated(null)
                setDraft((d) => ({ ...EMPTY, primaryOwner: d.primaryOwner, division: d.division }))
                setStep(0)
              }}
            >
              Create another
            </Button>
          </div>
        </div>
      </Page>
    )
  }

  return (
    <Page
      title="Create agent"
      description="Six steps to a governed AI agent: details, knowledge, audience, capabilities, governance and review."
    >
      <DataSourceBanner />
      <div className="grid gap-4 lg:grid-cols-[15rem_1fr]">
        <ol className="flex flex-row gap-1 overflow-x-auto lg:flex-col" aria-label="Wizard steps">
          {STEPS.map((s, i) => (
            <li key={s.title}>
              <button
                type="button"
                onClick={() => i < step && setStep(i)}
                disabled={i > step}
                aria-current={i === step ? 'step' : undefined}
                title={s.hint}
                className={cn(
                  'flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm whitespace-nowrap transition-colors',
                  i === step && 'bg-brand-muted font-medium text-primary',
                  i < step && 'text-foreground hover:bg-muted',
                  i > step && 'text-muted-foreground',
                )}
              >
                <span
                  className={cn(
                    'flex size-5 shrink-0 items-center justify-center rounded-full border text-xs',
                    i < step ? 'border-success bg-success text-success-foreground' : 'border-border',
                  )}
                  aria-hidden
                >
                  {i < step ? <Check className="size-3.5" /> : i + 1}
                </span>
                {s.title}
              </button>
            </li>
          ))}
        </ol>

        <section className="flex flex-col gap-4 rounded-xl border border-border/70 bg-card p-5">
          <div>
            <h2 className="text-lg font-semibold text-foreground">
              {step + 1}. {STEPS[step].title}
            </h2>
            <p className="text-sm text-muted-foreground">{STEPS[step].hint}</p>
          </div>

          {step === 0 && (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Agent name" hint="Shown to users in Copilot. Must be unique." className="sm:col-span-2">
                <Input value={draft.name} maxLength={80} onChange={(e) => set({ name: e.target.value })} placeholder="e.g. HR Policy Assistant" />
              </Field>
              <Field label="Description" hint="One or two sentences on what it does." className="sm:col-span-2">
                <Textarea value={draft.description} onChange={(e) => set({ description: e.target.value })} rows={2} />
              </Field>
              <Field label="Business purpose" hint="Why the business needs it; reviewers check this." className="sm:col-span-2">
                <Textarea value={draft.businessPurpose} onChange={(e) => set({ businessPurpose: e.target.value })} rows={2} />
              </Field>
              <Field label="Division" hint="The division accountable for the agent.">
                <select className={selectClass} value={draft.division} onChange={(e) => set({ division: e.target.value })}>
                  <option value="">Choose a division…</option>
                  {divisions.map((d) => (
                    <option key={d.code} value={d.code}>
                      {d.name} ({d.code})
                    </option>
                  ))}
                </select>
              </Field>
              <div />
              <Field label="Primary owner" hint="Defaults to you. Owners manage and review the agent.">
                <PersonSelect value={draft.primaryOwner} onChange={(primaryOwner) => set({ primaryOwner })} people={people} />
              </Field>
              <Field label="Secondary owner" hint="Must be a different person from the primary owner.">
                <PersonSelect
                  value={draft.secondaryOwner}
                  onChange={(secondaryOwner) => set({ secondaryOwner })}
                  people={people}
                  exclude={draft.primaryOwner ? [draft.primaryOwner] : []}
                />
              </Field>
            </div>
          )}

          {step === 1 && (
            <div className="flex flex-col gap-3">
              {draft.knowledgeSources.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No sources yet. You can add them now or later from Manage Agents.
                </p>
              ) : (
                <ul className="flex flex-col divide-y divide-border rounded-lg border border-border">
                  {draft.knowledgeSources.map((k, i) => (
                    <li key={`${k.kind}-${k.label}-${i}`} className="flex items-center gap-3 px-3 py-2 text-sm">
                      <span className="w-36 shrink-0 text-xs text-muted-foreground">{knowledgeKindLabel(k.kind)}</span>
                      <span className="min-w-0 flex-1 truncate" title={k.url ?? undefined}>
                        {k.label}
                      </span>
                      <Button
                        size="icon-sm"
                        variant="ghost"
                        aria-label={`Remove ${k.label}`}
                        title="Remove this source"
                        onClick={() => set({ knowledgeSources: draft.knowledgeSources.filter((_, j) => j !== i) })}
                      >
                        <Trash2 />
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
              <KnowledgeSourceForm
                workspaces={workspaces}
                onAdd={(sources) => set({ knowledgeSources: [...draft.knowledgeSources, ...sources] })}
              />
            </div>
          )}

          {step === 2 && (
            <AudienceEditor
              value={draft.audience}
              onChange={(audience) => set({ audience })}
              people={people}
              nameOf={nameOf}
              governance={draft}
            />
          )}

          {step === 3 && (
            <div className="grid gap-2 sm:grid-cols-2">
              {CAPABILITIES.map((c) => {
                const on = draft.capabilities.includes(c.id)
                return (
                  <label
                    key={c.id}
                    title={c.hint}
                    className={cn(
                      'flex cursor-pointer items-start gap-3 rounded-lg border px-3 py-2.5 transition-colors',
                      on ? 'border-primary/40 bg-brand-muted/50' : 'border-border/80 hover:bg-muted/40',
                    )}
                  >
                    <Checkbox
                      checked={on}
                      className="mt-0.5"
                      onCheckedChange={(v) =>
                        set({
                          capabilities: v
                            ? [...draft.capabilities, c.id]
                            : draft.capabilities.filter((x) => x !== c.id),
                        })
                      }
                    />
                    <span className="flex flex-col gap-0.5">
                      <span className="text-sm font-medium text-foreground">{c.label}</span>
                      <span className="text-xs text-muted-foreground">{c.hint}</span>
                    </span>
                  </label>
                )
              })}
            </div>
          )}

          {step === 4 && (
            <GovernanceEditor
              value={draft}
              onChange={(g) => set(g)}
            />
          )}

          {step === 5 && (
            <div className="flex flex-col gap-4">
              <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
                <Summary label="Name" value={draft.name} />
                <Summary label="Division" value={draft.division ? divisionName(draft.division) : '—'} />
                <Summary label="Description" value={draft.description || '—'} wide />
                <Summary label="Business purpose" value={draft.businessPurpose} wide />
                <Summary label="Primary owner" value={nameOf(draft.primaryOwner)} />
                <Summary label="Secondary owner" value={nameOf(draft.secondaryOwner)} />
                <Summary
                  label="Knowledge sources"
                  wide
                  value={
                    draft.knowledgeSources.length
                      ? draft.knowledgeSources.map((k) => `${knowledgeKindLabel(k.kind)}: ${k.label}`).join(' · ')
                      : 'None yet'
                  }
                />
                <Summary
                  label="Audience"
                  value={
                    draft.audience.kind === 'selected'
                      ? `${audienceLabel('selected')}: ${draft.audience.principals.map(nameOf).join(', ')}`
                      : audienceLabel(draft.audience.kind)
                  }
                />
                <Summary
                  label="Capabilities"
                  value={draft.capabilities.length ? draft.capabilities.map((c: CapabilityId) => capabilityLabel(c)).join(', ') : 'None'}
                />
                <Summary label="Classification" value={draft.classification} />
                <Summary
                  label="GDPR / external sharing / sensitive"
                  value={[draft.gdpr, draft.externalSharing, draft.sensitiveInformation].map((b) => (b ? 'Yes' : 'No')).join(' / ')}
                />
                <Summary label="Governance review" value="Due 180 days after creation, then every 180 days." wide />
              </dl>
              <CopilotStudioNotice />
            </div>
          )}

          <ErrorAlert error={error} />

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
            <Button
              variant="ghost"
              onClick={() => {
                setError(null)
                if (step === 0) navigate('ai-overview')
                else setStep(step - 1)
              }}
            >
              <ArrowLeft data-icon="inline-start" />
              {step === 0 ? 'Cancel' : 'Back'}
            </Button>
            {step < STEPS.length - 1 ? (
              <Button
                onClick={() => {
                  if (problem) return setError(problem)
                  setError(null)
                  setStep(step + 1)
                }}
                title={problem ?? `Continue to ${STEPS[step + 1].title}`}
              >
                Next
                <ArrowRight data-icon="inline-end" />
              </Button>
            ) : (
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => submit(true)}
                  title="Save without publishing; publish later from Manage Agents"
                >
                  Save as draft
                </Button>
                <Button disabled={busy} onClick={() => submit(false)} title="Record the agent and start provisioning">
                  {busy ? 'Creating…' : 'Create agent'}
                </Button>
              </div>
            )}
          </div>
        </section>
      </div>
    </Page>
  )
}

function Summary({ label, value, wide }: { label: string; value: string; wide?: boolean }) {
  return (
    <div className={cn('flex min-w-0 flex-col gap-0.5', wide && 'sm:col-span-2')}>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="break-words text-foreground">{value}</dd>
    </div>
  )
}
