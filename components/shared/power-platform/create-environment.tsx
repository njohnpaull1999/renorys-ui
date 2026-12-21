'use client'

import { useEffect, useId, useMemo, useState } from 'react'
import { ArrowLeft, CheckCircle2, Clock, XCircle } from 'lucide-react'

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import type { Navigate } from '@/components/shared/views'
import { cn } from '@/lib/utils'
import { getMe, getUsers, isApiConfigured } from '@/lib/api/client'
import type { Principal } from '@/lib/api/types'
import {
  directorySearchNote,
  mergePeople,
  rememberedPerson,
  useDirectorySearch,
} from '@/hooks/use-directory-search'
import {
  createPpEnvironment,
  listPpDivisions,
  type Classification,
  type DataPolicy,
  type EnvironmentRequestBody,
  type EnvironmentType,
  type PpEnvironment,
  type Region,
} from '@/lib/api/power-platform'
import { EnvStatusBadge, LoadProblem, PpPage, SimulatedNotice, envTypeHint } from './common'

// Developer isn't offered: Microsoft makes the creator its owner, so one RENORYS creates can't hold
// Dataverse or Copilot Studio. People create their own at make.powerapps.com.
const TYPES: EnvironmentType[] = ['Sandbox', 'Trial', 'Production']
const REGIONS: { id: Region; hint: string }[] = [
  { id: 'United Kingdom', hint: 'Data stays in UK datacentres. The default for most teams.' },
  { id: 'Europe', hint: 'Data stays in EU datacentres, for teams serving European entities.' },
]
const POLICIES: { id: DataPolicy; hint: string }[] = [
  {
    id: 'Business data only',
    hint: 'Only Business connectors (SharePoint, Outlook, Teams, Dataverse…). Required for Strictly Confidential.',
  },
  { id: 'Standard', hint: 'Business and Non-business connectors, but never mixed in one app or flow.' },
]
const CLASSIFICATIONS: { id: Classification; hint: string }[] = [
  { id: 'Internal', hint: 'Everyday business information.' },
  { id: 'Confidential', hint: 'Client or commercially sensitive data.' },
  { id: 'Strictly Confidential', hint: 'Highly sensitive data; needs the Business-data-only policy.' },
]

const selectClass =
  'h-9 w-full rounded-lg border border-input bg-card px-3 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50'

interface FormState {
  name: string
  purpose: string
  type: EnvironmentType
  region: Region
  division: string
  primaryOwner: string
  secondaryOwner: string
  dataPolicy: DataPolicy
  dataverse: boolean
  securityGroup: string
  classification: Classification
}

const EMPTY: FormState = {
  name: '',
  purpose: '',
  type: 'Sandbox',
  region: 'United Kingdom',
  division: '',
  primaryOwner: '',
  secondaryOwner: '',
  dataPolicy: 'Business data only',
  dataverse: false,
  securityGroup: '',
  classification: 'Internal',
}

/** Mirrors the service's rules so problems show before submitting. */
function validate(f: FormState): Partial<Record<keyof FormState, string>> {
  const p: Partial<Record<keyof FormState, string>> = {}
  const name = f.name.trim()
  if (name.length < 3 || name.length > 64) p.name = 'Use 3–64 characters.'
  if (f.purpose.trim().length < 20) p.purpose = 'At least 20 characters — what will be built, and for whom?'
  if (!f.division) p.division = 'Choose the division that will own it.'
  if (!f.primaryOwner.trim()) p.primaryOwner = 'A primary owner is required.'
  if (!f.secondaryOwner.trim()) p.secondaryOwner = 'A secondary owner is required.'
  else if (f.primaryOwner.trim().toLowerCase() === f.secondaryOwner.trim().toLowerCase())
    p.secondaryOwner = 'Must be a different person from the primary owner.'
  if (f.type === 'Production' && !f.securityGroup.trim())
    p.securityGroup = 'Production environments must be restricted to a security group.'
  if (f.classification === 'Strictly Confidential' && f.dataPolicy !== 'Business data only')
    p.dataPolicy = 'Strictly Confidential environments must use “Business data only”.'
  return p
}

function Field({
  label,
  hint,
  error,
  htmlFor,
  children,
}: {
  label: string
  hint?: string
  error?: string
  htmlFor?: string
  children: React.ReactNode
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={htmlFor} className="text-sm font-medium text-foreground">
        {label}
      </label>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      {children}
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  )
}

function ChoiceCards<T extends string>({
  label,
  value,
  onChange,
  options,
}: {
  label: string
  value: T
  onChange: (v: T) => void
  options: { id: T; hint: string }[]
}) {
  return (
    <RadioGroup
      value={value}
      onValueChange={(v) => onChange(v as T)}
      aria-label={label}
      className={cn('grid grid-cols-1 gap-2', options.length === 3 ? 'md:grid-cols-3' : 'sm:grid-cols-2')}
    >
      {options.map((o) => (
        <label
          key={o.id}
          className={cn(
            'flex cursor-pointer items-start gap-3 rounded-lg border px-3 py-2.5 transition-colors',
            value === o.id ? 'border-primary/40 bg-muted/40' : 'border-border hover:bg-muted/40',
          )}
        >
          <RadioGroupItem value={o.id} className="mt-0.5" />
          <span className="flex flex-col gap-0.5">
            <span className="text-sm font-medium text-foreground">{o.id}</span>
            <span className="text-xs text-muted-foreground">{o.hint}</span>
          </span>
        </label>
      ))}
    </RadioGroup>
  )
}

export function CreateEnvironmentPage({ navigate }: { navigate: Navigate }) {
  const ids = useId()
  const [form, setForm] = useState<FormState>(EMPTY)
  const [step, setStep] = useState<'form' | 'review' | 'done'>('form')
  const [touched, setTouched] = useState(false)
  const [divisions, setDivisions] = useState<{ name: string; code: string }[]>([])
  const [people, setPeople] = useState<Principal[]>([])
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<PpEnvironment | null>(null)

  useEffect(() => {
    if (!isApiConfigured) return
    const ctrl = new AbortController()
    listPpDivisions(ctrl.signal).then(setDivisions).catch(() => undefined)
    getUsers(undefined, ctrl.signal)
      .then(setPeople)
      .catch(() => undefined)
    getMe(ctrl.signal)
      .then((me) =>
        setForm((f) => ({
          ...f,
          primaryOwner: f.primaryOwner || me.upn,
          division: f.division || me.divisionCode || '',
        })),
      )
      .catch(() => undefined)
    return () => ctrl.abort()
  }, [])

  // `people` is only the directory's first page: what's typed in an owner field searches all of it
  // on the server, unless it's already someone's sign-in name.
  const isKnown = (v: string) =>
    Boolean(rememberedPerson(v.trim())) || people.some((p) => p.upn.toLowerCase() === v.trim().toLowerCase())
  const poSearch = useDirectorySearch(isKnown(form.primaryOwner) ? '' : form.primaryOwner)
  const soSearch = useDirectorySearch(isKnown(form.secondaryOwner) ? '' : form.secondaryOwner)
  const suggestions = mergePeople(mergePeople(people, poSearch.found), soSearch.found)
  const poNote = directorySearchNote(poSearch, poSearch.found.length)
  const soNote = directorySearchNote(soSearch, soSearch.found.length)

  const problems = useMemo(() => validate(form), [form])
  const valid = Object.keys(problems).length === 0
  const show = (k: keyof FormState) => (touched ? problems[k] : undefined)
  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setForm((f) => ({ ...f, [k]: v }))
  const divisionName = divisions.find((d) => d.code === form.division)?.name ?? form.division

  async function submit() {
    setSubmitting(true)
    setError(null)
    const body: EnvironmentRequestBody = {
      ...form,
      name: form.name.trim(),
      purpose: form.purpose.trim(),
      primaryOwner: form.primaryOwner.trim(),
      secondaryOwner: form.secondaryOwner.trim(),
      securityGroup: form.securityGroup.trim() || null,
      dataverse: form.dataverse || Boolean(form.securityGroup.trim()) || form.type === 'Trial',
    }
    try {
      setResult(await createPpEnvironment(body))
      setStep('done')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The request could not be submitted.')
    } finally {
      setSubmitting(false)
    }
  }

  if (step === 'done' && result) {
    const pending = result.status === 'Pending approval'
    const failed = result.status === 'Failed'
    return (
      <PpPage title="Create Environment" description="Request a governed Power Platform environment.">
        <Card data-testid="pp-create-result">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              {failed ? (
                <XCircle className="size-5 text-destructive" />
              ) : pending ? (
                <Clock className="size-5 text-warning" />
              ) : (
                <CheckCircle2 className="size-5 text-success" />
              )}
              {failed
                ? 'Environment wasn’t created'
                : pending
                  ? 'Request submitted for approval'
                  : 'Environment is being created'}
            </CardTitle>
            <CardDescription>
              {pending
                ? `“${result.name}” is a Production environment, so someone other than you must approve it. You'll see the decision in My Environments.`
                : result.status === 'Failed'
                  ? `Power Platform couldn't create “${result.name}”: ${result.provisioningError ?? 'no reason given.'}`
                  : result.simulated
                    ? `“${result.name}” is provisioning (simulated) and will be Active in about 10 seconds.`
                    : `“${result.name}” is being created in Power Platform with Dataverse. It takes a few minutes; it becomes Active with its data policy applied. Follow it in My Environments.`}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-2 text-sm">
            <div className="flex items-center gap-2">
              Status: <EnvStatusBadge status={result.status} />
            </div>
            <p className="text-muted-foreground">Reference: {result.id} — the request has been recorded in the audit log.</p>
          </CardContent>
          <CardFooter className="flex flex-wrap gap-2 border-t pt-3">
            <Button onClick={() => navigate('pp-environments')}>Go to My Environments</Button>
            <Button
              variant="outline"
              onClick={() => {
                setForm((f) => ({ ...EMPTY, primaryOwner: f.primaryOwner, division: f.division }))
                setTouched(false)
                setResult(null)
                setStep('form')
              }}
            >
              Request another
            </Button>
          </CardFooter>
        </Card>
      </PpPage>
    )
  }

  if (step === 'review') {
    const rows: [string, string][] = [
      ['Name', form.name.trim()],
      ['Type', form.type],
      ['Region', form.region],
      ['Division', divisionName],
      ['Primary owner', form.primaryOwner.trim()],
      ['Secondary owner', form.secondaryOwner.trim()],
      ['Data policy', form.dataPolicy],
      ['Dataverse', form.dataverse || form.securityGroup.trim() || form.type === 'Trial' ? 'Yes' : 'No'],
      ['Security group', form.securityGroup.trim() || 'Not restricted'],
      ['Classification', form.classification],
      ['Business justification', form.purpose.trim()],
    ]
    return (
      <PpPage title="Create Environment" description="Check the request before you submit it.">
        <SimulatedNotice compact />
        <Card>
          <CardHeader>
            <CardTitle>Review your request</CardTitle>
            <CardDescription>
              {form.type === 'Production'
                ? 'Production: this goes to approval. Someone other than you must approve it.'
                : `${form.type}: no approval needed — it will be provisioned straight away.`}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <dl className="divide-y divide-border">
              {rows.map(([k, v]) => (
                <div key={k} className="grid grid-cols-1 gap-1 py-2 text-sm sm:grid-cols-[12rem_1fr]">
                  <dt className="text-muted-foreground">{k}</dt>
                  <dd className="min-w-0 break-words text-foreground">{v}</dd>
                </div>
              ))}
            </dl>
            {error && (
              <Alert variant="destructive" className="mt-3">
                <AlertTitle>Not submitted</AlertTitle>
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}
          </CardContent>
          <CardFooter className="flex flex-wrap gap-2 border-t pt-3">
            <Button variant="outline" onClick={() => setStep('form')} disabled={submitting}>
              <ArrowLeft className="size-4" /> Back
            </Button>
            <Button onClick={submit} disabled={submitting} data-testid="pp-submit">
              {submitting ? 'Submitting…' : form.type === 'Production' ? 'Submit for approval' : 'Create environment'}
            </Button>
          </CardFooter>
        </Card>
      </PpPage>
    )
  }

  return (
    <PpPage
      title="Create Environment"
      description="Request a governed Power Platform environment: choose its type, owners and data policy."
    >
      <SimulatedNotice compact />
      {!isApiConfigured && <LoadProblem error={null} />}
      <datalist id={`${ids}-people`}>
        {suggestions.map((p) => (
          <option key={p.upn} value={p.upn}>
            {p.displayName}
          </option>
        ))}
      </datalist>

      <Card>
        <CardHeader>
          <CardTitle>About the environment</CardTitle>
          <CardDescription>What it is for and what kind of environment it should be.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <Field label="Environment name" htmlFor={`${ids}-name`} hint="3–64 characters, e.g. “Finance Automation”." error={show('name')}>
            <Input id={`${ids}-name`} value={form.name} maxLength={64} onChange={(e) => set('name', e.target.value)} />
          </Field>
          <Field
            label="Business justification"
            htmlFor={`${ids}-purpose`}
            hint="What will be built, for whom, and why an existing environment won't do. Approvers read this."
            error={show('purpose')}
          >
            <Textarea id={`${ids}-purpose`} value={form.purpose} maxLength={2000} onChange={(e) => set('purpose', e.target.value)} />
          </Field>
          <Field label="Environment type" hint="Production needs approval by someone other than you.">
            <ChoiceCards
              label="Environment type"
              value={form.type}
              onChange={(v) => set('type', v)}
              options={TYPES.map((t) => ({ id: t, hint: envTypeHint[t] }))}
            />
          </Field>
          <Field label="Region" hint="Where the environment's data is stored. It can't be moved later.">
            <ChoiceCards label="Region" value={form.region} onChange={(v) => set('region', v)} options={REGIONS} />
          </Field>
          <Field label="Division" htmlFor={`${ids}-division`} hint="The division accountable for the environment." error={show('division')}>
            <select
              id={`${ids}-division`}
              className={selectClass}
              value={form.division}
              onChange={(e) => set('division', e.target.value)}
            >
              <option value="">Choose a division…</option>
              {divisions.map((d) => (
                <option key={d.code} value={d.code}>
                  {d.name}
                </option>
              ))}
            </select>
          </Field>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Ownership and access</CardTitle>
          <CardDescription>Two different owners, so the environment is never orphaned.</CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Field label="Primary owner" htmlFor={`${ids}-po`} hint="Accountable for the environment and its content." error={show('primaryOwner')}>
            <Input
              id={`${ids}-po`}
              list={`${ids}-people`}
              placeholder="name@cloudaventa.com"
              value={form.primaryOwner}
              onChange={(e) => set('primaryOwner', e.target.value)}
            />
            {poNote && (
              <p className="text-xs text-muted-foreground" aria-live="polite">
                {poNote}
              </p>
            )}
          </Field>
          <Field label="Secondary owner" htmlFor={`${ids}-so`} hint="Covers for the primary owner. Must be a different person." error={show('secondaryOwner')}>
            <Input
              id={`${ids}-so`}
              list={`${ids}-people`}
              placeholder="name@cloudaventa.com"
              value={form.secondaryOwner}
              onChange={(e) => set('secondaryOwner', e.target.value)}
            />
            {soNote && (
              <p className="text-xs text-muted-foreground" aria-live="polite">
                {soNote}
              </p>
            )}
          </Field>
          <div className="md:col-span-2">
            <Field
              label={form.type === 'Production' ? 'Security group' : 'Security group (optional)'}
              htmlFor={`${ids}-sg`}
              hint="Only members of this Entra ID security group (name or object id) can use the environment. Adds Dataverse, which Power Platform needs to apply it. Required for Production."
              error={show('securityGroup')}
            >
              <Input
                id={`${ids}-sg`}
                placeholder="e.g. SG-Finance-PowerPlatform"
                value={form.securityGroup}
                maxLength={200}
                onChange={(e) => set('securityGroup', e.target.value)}
              />
            </Field>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Data and protection</CardTitle>
          <CardDescription>
            Which connectors apps and flows may use, and how sensitive the data is. Consumer storage and social
            connectors (Dropbox, Gmail, Google Drive, Box, X, FTP) are blocked in every environment.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <Field label="Data policy (DLP)" error={show('dataPolicy')}>
            <ChoiceCards label="Data policy" value={form.dataPolicy} onChange={(v) => set('dataPolicy', v)} options={POLICIES} />
          </Field>
          <Field label="Classification" hint="The sensitivity of the data the environment will hold.">
            <ChoiceCards
              label="Classification"
              value={form.classification}
              onChange={(v) => set('classification', v)}
              options={CLASSIFICATIONS}
            />
          </Field>
          <label className="flex items-start justify-between gap-4 rounded-lg border border-border px-3 py-2.5">
            <span className="flex flex-col gap-0.5">
              <span className="text-sm font-medium text-foreground">Add a Dataverse database</span>
              <span className="text-xs text-muted-foreground">
                {form.type === 'Trial'
                  ? 'Included: a Trial environment comes with Dataverse.'
                  : form.securityGroup.trim()
                    ? 'Included: limiting the environment to a security group needs Dataverse. Uses Dataverse capacity.'
                    : 'Needed for model-driven apps, Copilot Studio agents and structured business data. Uses Dataverse capacity.'}
              </span>
            </span>
            <Switch
              checked={form.dataverse || Boolean(form.securityGroup.trim()) || form.type === 'Trial'}
              disabled={Boolean(form.securityGroup.trim()) || form.type === 'Trial'}
              onCheckedChange={(v) => set('dataverse', Boolean(v))}
              aria-label="Add a Dataverse database"
            />
          </label>
        </CardContent>
      </Card>

      <div className="flex flex-wrap items-center gap-2">
        <Button
          data-testid="pp-review"
          onClick={() => {
            setTouched(true)
            if (valid) setStep('review')
          }}
        >
          Review request
        </Button>
        <Button variant="outline" onClick={() => navigate('pp-environments')}>
          Cancel
        </Button>
        {touched && !valid && (
          <span className="text-sm text-destructive">Fix the highlighted fields to continue.</span>
        )}
      </div>
    </PpPage>
  )
}
