'use client'

import { useEffect, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CircleCheck,
  Database,
  FileText,
  Info,
  Lightbulb,
  Settings2,
  ShieldCheck,
  Trash2,
  UserRound,
  Users,
  type LucideIcon,
} from 'lucide-react'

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
  PLATFORMS,
  type AgentPlatform,
} from '@/lib/api/agents'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { DataSourceBanner } from '@/components/shared/data-source'
import { ToneBadge } from '@/components/shared/status'
import type { Navigate } from '@/components/shared/views'
import { BRAND_ASSETS, BrandImage } from '@/components/shared/brand-image'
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

const STEPS: { title: string; short: string; hint: string; icon: LucideIcon }[] = [
  { title: 'Agent details', short: 'Name, purpose and owners', hint: 'Provide a clear name, description and owners for your AI agent.', icon: FileText },
  { title: 'Knowledge sources', short: 'Define data and content access', hint: 'What the agent can read to ground its answers.', icon: Database },
  { title: 'Audience', short: 'Who can use this agent', hint: 'Choose who can use the agent.', icon: Users },
  { title: 'Capabilities', short: 'Actions, tools and permissions', hint: 'What the agent is allowed to do.', icon: Settings2 },
  { title: 'Governance', short: 'Compliance and policy settings', hint: 'Classification and data-protection answers.', icon: ShieldCheck },
  { title: 'Review', short: 'Check and create', hint: 'Check everything, then create the agent.', icon: CircleCheck },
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
  platform: 'm365-copilot',
  instructions: '',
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
      <Page title="Create agent" description="Your agent has been recorded in RENORYS.">
        <div className="flex max-w-2xl flex-col gap-4 rounded-xl border border-border/70 bg-card p-5" data-testid="agent-created">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-lg font-semibold text-foreground">{created.name}</h2>
            <ToneBadge tone={STATUS_TONE[created.status]}>{created.status}</ToneBadge>
          </div>
          <p className="text-sm text-muted-foreground">
            {created.provisioningError
              ? `Saved as a draft: Microsoft couldn\u2019t create it. ${created.provisioningError}`
              : created.status === 'Draft'
                ? 'Saved as a draft. Publish it from Manage Agents when it is ready.'
                : created.msId
                  ? `Created in ${PLATFORMS.find((p) => p.id === created.platform)?.label}. It's now in the Agent Registry for governance and recertification.`
                  : created.status === 'Provisioning'
                    ? 'Provisioning — this takes about ten seconds.'
                    : 'Provisioning complete. The agent is active for its audience.'}
          </p>
          {created.msUrl && (
            <a className="text-sm text-primary hover:underline" href={created.msUrl} target="_blank" rel="noreferrer">
              {created.platform === 'm365-copilot' ? 'Manage in the Microsoft 365 admin centre (Agents)' : `Open in ${PLATFORMS.find((p) => p.id === created.platform)?.label}`}
            </a>
          )}
          {(created.platform ?? 'renorys') === 'renorys' && (
            <>
              <ProvisioningTimeline steps={created.provisioning} />
              <CopilotStudioNotice />
            </>
          )}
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

  const StepIcon = STEPS[step].icon
  const last = step === STEPS.length - 1

  return (
    <div className="flex w-full flex-1 flex-col gap-4 p-4 pb-24 md:px-6 md:py-5 md:pb-24">
      <AgentBanner />
      <DataSourceBanner />

      {/* Compact progress for small screens; the vertical stepper from lg up. */}
      <div className="flex items-center gap-3 rounded-xl border border-border/70 bg-card px-4 py-3 lg:hidden" aria-label="Progress">
        <span className="text-sm font-medium text-foreground">
          Step {step + 1} of {STEPS.length}: {STEPS[step].title}
        </span>
        <span className="ml-auto h-1.5 w-28 overflow-hidden rounded-full bg-muted" aria-hidden>
          <span className="block h-full rounded-full bg-primary" style={{ width: `${((step + 1) / STEPS.length) * 100}%` }} />
        </span>
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-[17rem_minmax(0,1fr)] xl:grid-cols-[19rem_minmax(0,1fr)]">
        <nav aria-label="Wizard steps" className="hidden rounded-xl border border-border/70 bg-card p-3 shadow-xs lg:block">
          <ol className="relative flex flex-col gap-1">
            {STEPS.map((s, i) => {
              const Icon = s.icon
              const done = i < step
              const current = i === step
              return (
                <li key={s.title} className="relative">
                  {i < STEPS.length - 1 && (
                    <span aria-hidden className="absolute top-12 bottom-[-0.5rem] left-[1.6rem] w-px bg-border" />
                  )}
                  <button
                    type="button"
                    onClick={() => i < step && setStep(i)}
                    disabled={i > step}
                    aria-current={current ? 'step' : undefined}
                    title={done ? `Back to ${s.title}` : s.hint}
                    className={cn(
                      'relative flex w-full items-center gap-3 rounded-lg px-3 py-3 text-left transition-colors',
                      current && 'bg-brand-muted shadow-[inset_3px_0_0_var(--color-primary)]',
                      done && 'hover:bg-muted/60',
                      !current && !done && 'opacity-80',
                    )}
                  >
                    <span
                      aria-hidden
                      className={cn(
                        'z-10 flex size-8 shrink-0 items-center justify-center rounded-full border text-sm font-semibold',
                        current && 'border-primary bg-primary text-primary-foreground',
                        done && 'border-success bg-success text-success-foreground',
                        !current && !done && 'border-border bg-card text-muted-foreground',
                      )}
                    >
                      {done ? <Check className="size-4" /> : i + 1}
                    </span>
                    <Icon aria-hidden className={cn('size-5 shrink-0', current ? 'text-primary' : 'text-muted-foreground')} />
                    <span className="flex min-w-0 flex-col">
                      <span className={cn('text-sm font-semibold', current ? 'text-primary' : 'text-foreground')}>{s.title}</span>
                      <span className="truncate text-xs text-muted-foreground">{s.short}</span>
                    </span>
                  </button>
                </li>
              )
            })}
          </ol>
        </nav>

        <section className="flex min-w-0 flex-col gap-5 rounded-xl border border-border/70 bg-card p-5 shadow-xs md:p-6" aria-labelledby="agent-step-title">
          <header className="flex items-start gap-4">
            <StepIcon aria-hidden className="mt-1 size-5 shrink-0 text-primary" />
            <div>
              <h2 id="agent-step-title" className="text-xl font-semibold tracking-tight text-foreground">
                {step + 1}. {STEPS[step].title}
              </h2>
              <p className="text-sm text-muted-foreground">{STEPS[step].hint}</p>
            </div>
          </header>

          {step === 0 && (
            <div className="grid gap-6 xl:grid-cols-2">
              <div className="flex flex-col gap-4">
                <Field label="Agent name *" hint="Shown to users in Copilot. Must be unique.">
                  <Input
                    value={draft.name}
                    maxLength={80}
                    required
                    aria-required
                    onChange={(e) => set({ name: e.target.value })}
                    placeholder="e.g. HR Policy Assistant"
                  />
                </Field>
                <Field label="Description" hint="One or two sentences on what it does.">
                  <Textarea
                    value={draft.description}
                    onChange={(e) => set({ description: e.target.value })}
                    rows={3}
                    placeholder="Briefly describe what the agent does…"
                  />
                  <CharCount value={draft.description} />
                </Field>
                <Field label="Where should it run? *" hint={PLATFORMS.find((p) => p.id === draft.platform)?.hint}>
                  <select
                    className={selectClass}
                    value={draft.platform}
                    onChange={(e) => set({ platform: e.target.value as AgentPlatform })}
                    data-testid="agent-platform"
                  >
                    {PLATFORMS.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Instructions" hint="What the agent should do and how. RENORYS adds its governance rules.">
                  <Textarea
                    value={draft.instructions}
                    onChange={(e) => set({ instructions: e.target.value })}
                    rows={4}
                    placeholder="e.g. Answer questions about our HR policies. Quote the policy and link to it."
                  />
                </Field>
                <Field label="Business purpose *" hint="Describe the business need and expected benefits; reviewers check this.">
                  <Textarea
                    value={draft.businessPurpose}
                    required
                    aria-required
                    onChange={(e) => set({ businessPurpose: e.target.value })}
                    rows={3}
                    placeholder="Why do you need this agent? What business problem does it solve?"
                  />
                  <CharCount value={draft.businessPurpose} />
                </Field>
              </div>

              <div className="flex flex-col gap-4">
                <Field label="Division / Department *" hint="Business area owning this agent.">
                  <select
                    className={selectClass}
                    value={draft.division}
                    required
                    aria-required
                    onChange={(e) => set({ division: e.target.value })}
                  >
                    <option value="">Select division</option>
                    {divisions.map((d) => (
                      <option key={d.code} value={d.code}>
                        {d.name} ({d.code})
                      </option>
                    ))}
                  </select>
                </Field>

                <fieldset className="flex flex-col gap-3 rounded-xl border border-brand/15 bg-brand-muted/50 p-4">
                  <legend className="sr-only">Accountable owners</legend>
                  <p className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
                    Accountable owners (2 required) *
                    <Info
                      className="size-4 text-primary"
                      aria-label="Two different people are accountable: they manage the agent and complete its governance reviews."
                    >
                      <title>Two different people are accountable: they manage the agent and complete its governance reviews.</title>
                    </Info>
                  </p>
                  <OwnerField label="Primary owner *" hint="Person responsible for this agent. Defaults to you.">
                    <PersonSelect value={draft.primaryOwner} onChange={(primaryOwner) => set({ primaryOwner })} people={people} />
                  </OwnerField>
                  <OwnerField label="Secondary owner *" hint="Second accountable owner for governance; a different person.">
                    <PersonSelect
                      value={draft.secondaryOwner}
                      onChange={(secondaryOwner) => set({ secondaryOwner })}
                      people={people}
                      exclude={draft.primaryOwner ? [draft.primaryOwner] : []}
                    />
                  </OwnerField>
                </fieldset>

                <aside className="rounded-xl border border-success/20 bg-success-muted/60 p-4 text-sm" aria-label="Tips for agent names">
                  <p className="flex items-center gap-2 font-semibold text-foreground">
                    <Lightbulb aria-hidden className="size-4 text-success" />
                    Good agent names
                  </p>
                  <ul className="mt-2 flex flex-col gap-1 text-[13px] text-foreground/80">
                    {[
                      'Use a clear and descriptive name',
                      'Indicate the function (e.g. HR, Finance, Legal)',
                      'Avoid generic names like “Assistant”',
                      'Keep it short and easy to understand',
                    ].map((t) => (
                      <li key={t} className="flex items-start gap-2">
                        <Check aria-hidden className="mt-0.5 size-3.5 shrink-0 text-success" />
                        {t}
                      </li>
                    ))}
                  </ul>
                </aside>
              </div>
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
                <Summary label="Runs in" value={PLATFORMS.find((p) => p.id === draft.platform)?.label ?? '—'} />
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
              {draft.platform === 'renorys' ? (
                <CopilotStudioNotice />
              ) : (
                <p className="text-sm text-muted-foreground">
                  Creating it makes it real in {PLATFORMS.find((p) => p.id === draft.platform)?.label}: if Microsoft refuses, it&apos;s kept
                  as a draft with the reason.
                </p>
              )}
            </div>
          )}

          <ErrorAlert error={error} />
        </section>
      </div>

      {/* Persistent actions. */}
      <div className="sticky bottom-0 z-10 -mx-4 mt-auto border-t border-border bg-card/95 px-4 py-3 backdrop-blur md:-mx-6 md:px-6">
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button variant="outline" onClick={() => navigate('ai-overview')} title="Leave without creating an agent">
            Cancel
          </Button>
          {step > 0 && (
            <Button
              variant="outline"
              onClick={() => {
                setError(null)
                setStep(step - 1)
              }}
            >
              <ArrowLeft data-icon="inline-start" />
              Back
            </Button>
          )}
          {!last ? (
            <Button
              onClick={() => {
                if (problem) return setError(problem)
                setError(null)
                setStep(step + 1)
              }}
              title={problem ?? `Continue to ${STEPS[step + 1].title}`}
              data-testid="agent-next"
            >
              Next
              <ArrowRight data-icon="inline-end" />
            </Button>
          ) : (
            <>
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => submit(true)}
                title="Save without publishing; publish later from Manage Agents"
              >
                Save as draft
              </Button>
              <Button disabled={busy} onClick={() => submit(false)} title="Record the agent and start provisioning" data-testid="agent-create">
                {busy ? 'Creating…' : 'Create Agent'}
              </Button>
            </>
          )}
        </div>
      </div>
    </div>
  )
}

/** "Create AI Agent": the agent icon, the purpose, and the RenOrisX agent robot. */
function AgentBanner() {
  return (
    <section
      aria-label="Create AI Agent"
      className="relative min-h-36 overflow-hidden rounded-xl border border-brand/15 bg-gradient-to-r from-card via-brand-muted/50 to-brand-muted px-6 py-6 shadow-xs md:px-8"
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- static brand artwork */}
      <img
        src={`${BRAND_ASSETS}/hero-clouds-1200.webp`}
        alt=""
        aria-hidden
        width={1200}
        height={298}
        className="pointer-events-none absolute right-0 bottom-0 hidden h-full w-auto max-w-[60%] object-contain object-right-bottom opacity-40 md:block"
      />
      <div className="relative z-10 flex max-w-xl items-start gap-4">
        <BrandImage name="ai-agent" size={56} priority className="size-14" />
        <div>
          <h1 className="text-[28px] leading-9 font-bold tracking-tight text-foreground md:text-[32px]">Create AI Agent</h1>
          <p className="text-base font-medium text-foreground/80 md:text-lg">Build a governed AI agent for your organisation</p>
          <p className="mt-1 text-sm text-muted-foreground">Follow six steps to configure, secure and deploy your agent.</p>
        </div>
      </div>
      {/* Small screens: the robot sits below the text, never over it. */}
      <div aria-hidden className="relative z-10 mt-3 flex justify-end md:hidden">
        {/* eslint-disable-next-line @next/next/no-img-element -- optimised illustration, explicit size */}
        <img
          src={`${BRAND_ASSETS}/ai-agent-robot-480.webp`}
          alt=""
          width={480}
          height={406}
          decoding="async"
          className="h-24 w-auto object-contain drop-shadow-lg"
        />
      </div>
      <div aria-hidden className="pointer-events-none absolute inset-y-0 right-4 hidden items-center gap-4 md:flex lg:right-8">
        <div className="hidden items-center gap-3 xl:flex">
          <BrandImage name="sharepoint" size={44} className="size-11 translate-y-4 drop-shadow-md" />
          <BrandImage name="teams" size={44} className="size-11 -translate-y-4 drop-shadow-md" />
          <BrandImage name="copilot" size={52} className="size-13 drop-shadow-md" />
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element -- optimised illustration, explicit size */}
        <img
          src={`${BRAND_ASSETS}/ai-agent-robot-480.webp`}
          srcSet={`${BRAND_ASSETS}/ai-agent-robot-480.webp 1x, ${BRAND_ASSETS}/ai-agent-robot-960.webp 2x`}
          alt=""
          width={480}
          height={406}
          fetchPriority="high"
          decoding="async"
          className="h-32 w-auto object-contain drop-shadow-lg lg:h-36"
          data-testid="agent-robot"
        />
        <BrandImage name="outlook" size={44} className="hidden size-11 translate-y-5 drop-shadow-md xl:block" />
      </div>
    </section>
  )
}

function OwnerField({ label, hint, children }: { label: string; hint: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5 text-sm font-medium text-foreground">
      {label}
      <span className="flex items-center gap-2">
        <UserRound aria-hidden className="size-5 shrink-0 text-muted-foreground" />
        <span className="min-w-0 flex-1">{children}</span>
      </span>
      <span className="pl-7 text-xs font-normal text-muted-foreground">{hint}</span>
    </label>
  )
}

/** Length, shown as information only: the service sets no limit. */
function CharCount({ value }: { value: string }) {
  return (
    <span className="self-end text-xs font-normal text-muted-foreground tabular-nums">
      {value.length} character{value.length === 1 ? '' : 's'}
    </span>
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
