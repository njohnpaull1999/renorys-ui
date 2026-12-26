'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowUp, Check, ExternalLink, PanelRight, RotateCcw, Trash2, TriangleAlert, X } from 'lucide-react'

import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { useCloseOnNavigate, useFlowFrameStyle } from '@/components/workspace/flow-frame'
import { useShellNavigation } from '@/components/app-shell/app-shell'
import { ScrollArea } from '@/components/ui/scroll-area'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/textarea'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupTextarea,
} from '@/components/ui/input-group'
import {
  ChatBubble,
  FlowHeader,
  TypingBubble,
  type ChatLink,
  type ChatMessage,
} from '@/components/workspace/chat'
import { ChoicePicker, type Unavailable } from '@/components/workspace/choice-picker'
import { WorkspaceTypeMark } from '@/components/shared/product-marks'
import { LiveSummaryPanel } from '@/components/workspace/live-summary-panel'
import { usePolling } from '@/hooks/use-api'
import {
  ACTING_USER,
  ApiError,
  discardRequest,
  getRequest,
  getUsers,
  getWorkspace,
  getWorkspaceTypes,
  policyCheck,
  previewName,
  retryRequest,
  submitWorkspace,
} from '@/lib/api/client'
import type {
  Division,
  NamePreview,
  PolicyEvaluation,
  Principal,
  ProvisioningRequest,
  WorkspaceRequestBody,
  WorkspaceTypeSpec,
} from '@/lib/api/types'
import { getDivisions } from '@/lib/api/client'
import { displayText } from '@/lib/branding'
import { useConversationClearance } from '@/hooks/use-conversation-clearance'
import {
  asksPersonalData,
  asksSensitivity,
  guestAccessChoices,
  guestAccessPatch,
  guestAnswerForType,
  sensitivityChoices,
  typeRulesPatch,
} from '@/lib/workspace-rules'
import { AUTO_APPROVED, getFeatureSettings, getMyCreationRestrictions } from '@/lib/api/governance'
import { useLiveSummary } from '@/hooks/use-live-summary'
import { featureFlags } from '@/lib/config'
import {
  ANSWER_NAMES,
  answerLabel,
  changeNote,
  replayAnswers,
  type Answers,
} from '@/lib/create-answers'
import { PolicyError, isPolicyMessage } from '@/components/shared/governance/policy-message'

/**
 * The create-workspace conversation, driven by the governance service.
 *
 * The questions are still a fixed sequence — turning free text into a typed
 * request is a later phase — but everything the sequence produces is real: the
 * options come from the service's workspace-type catalogue, the governed name
 * and policy verdict are recomputed server-side on every answer, and
 * submitting provisions through the same pipeline the API exposes.
 *
 * The step list is derived from the selected type rather than fixed, so a deal
 * site is asked for its deal code and a plain SharePoint site is not.
 */

/** Asked both by the opener and by the first step, so it lives in one place —
 *  the duplicate-question guard compares prompt text exactly. */
const TYPE_QUESTION = 'What type of workspace are you setting up?'

/** Who approves, as the service decides it: both nominated Business Owners in order, the requester
 *  too when they are one; null for a request without owners (a delegated approver decides). */
function ownerApprovers(body: WorkspaceRequestBody): string | null {
  const me = ACTING_USER.toLowerCase()
  const name = (upn: string) => (upn.toLowerCase() === me ? `you (${upn})` : upn)
  return body.primaryOwner && body.secondaryOwner
    ? `both Business Owners: ${name(body.primaryOwner)} first, then ${name(body.secondaryOwner)}`
    : null
}

/** People for an owner question, the requester first and marked as the default. */
function ownerChoices(people: { displayName: string; upn: string }[]) {
  const me = ACTING_USER.toLowerCase()
  return [...people]
    .sort((a, b) => Number(b.upn.toLowerCase() === me) - Number(a.upn.toLowerCase() === me))
    .map((p) => ({ label: p.displayName, value: p.upn, hint: p.upn.toLowerCase() === me ? `${p.upn} · you (default)` : p.upn }))
}

/** A new request. While the AI-ready question is hidden, it answers "No" for it. */
function startBody(): WorkspaceRequestBody {
  return {
    workspaceType: 'SharePoint Site',
    ...(featureFlags.aiReadyQuestionEnabled ? {} : { aiReady: false }),
  }
}

/** Said after "Yes" to the AI-ready question. */
function aiReadyNote(rotCleanup: string): string {
  return (
    'AI-ready workspaces are prepared for approved AI, Copilot and agent capabilities and are subject ' +
    `to enhanced content governance. ROT cleanup: ${rotCleanup} — redundant, obsolete and trivial ` +
    'content is assessed for remediation; nothing is deleted without an approved remediation action.'
  )
}

const PERSONAL_DATA_CHOICES = [
  { label: 'Yes', hint: 'Personal data of clients, staff or other individuals' },
  { label: 'No' },
  { label: 'Do not know', hint: 'Recorded for a privacy review to follow up' },
]

type StepKey =
  | 'type'
  | 'name'
  | 'division'
  | 'externalGuests'
  | 'guestDomains'
  | 'sensitivity'
  | 'personalData'
  | 'aiReady'
  | 'fileArchiving'
  | 'dealCode'
  | 'primaryOwner'
  | 'secondaryOwner'
  | 'justification'

interface Choice {
  label: string
  value?: string
  hint?: string
  mark?: React.ReactNode
}

interface StepDef {
  key: StepKey
  prompt: string
  kind: 'choice' | 'text'
  /** Composer placeholder for text steps; search placeholder for choices. */
  placeholder?: string
  choices?: Choice[]
  /** Filled in without asking; Edit changes it. */
  preset?: string
  /** The choices are people: typing searches the whole directory. */
  people?: boolean
  /** Someone this question can't take, and why. */
  unavailable?: Unavailable[]
  /** Turns the chosen or typed answer into a patch on the request. */
  apply: (answer: string) => Partial<WorkspaceRequestBody>
  /** What the user's reply reads as in the transcript. */
  echo?: (answer: string) => string
  /** Something the assistant says after this answer, before the next question. */
  note?: (answer: string) => string | undefined
}

type Phase =
  | 'loading'
  | 'collecting'
  | 'ready'
  | 'submitting'
  | 'awaiting-approval'
  | 'provisioning'
  | 'done'
  | 'blocked'
  | 'failed'
  | 'discarded'

/** What choosing a workspace type sets on the request. Shared by the type
 *  question and by a type chosen before the conversation starts. */
function typePatch(chosen: WorkspaceTypeSpec | undefined, type: string): Partial<WorkspaceRequestBody> {
  return {
    workspaceType: type as WorkspaceRequestBody['workspaceType'],
    templateId: chosen?.templateId ?? null,
    // A locked type carries its own division; anything else is asked.
    divisionCode: chosen?.lockedDivisionCode ?? null,
    // Guest access is asked later, or (question hidden) answered from the type.
    ...(featureFlags.externalGuestsQuestionEnabled
      ? { sensitivity: null, externalSharing: null, externalGuestAccess: null, guestDomains: [] }
      : guestAnswerForType(chosen ?? null)),
    // What the type answers itself: an automatic label, "No" for PII where it can't be stored.
    ...typeRulesPatch(chosen),
  }
}

function buildSteps(
  body: WorkspaceRequestBody,
  specs: WorkspaceTypeSpec[],
  spec: WorkspaceTypeSpec | null,
  divisions: Division[],
  people: Principal[],
  askPartnerDomains: boolean,
): StepDef[] {
  const steps: StepDef[] = [
    {
      key: 'type',
      prompt: TYPE_QUESTION,
      kind: 'choice',
      placeholder: 'Search workspace types…',
      choices: specs.map((s) => ({
        label: s.type,
        hint: s.description,
        mark: <WorkspaceTypeMark type={s.type} className="size-8" />, // design-ok: workspace type mark
      })),
      apply: (answer) => typePatch(specs.find((s) => s.type === answer), answer),
      echo: (answer) => `A ${answer.toLowerCase()}.`,
      note: (answer) => specs.find((s) => s.type === answer)?.selectionNotice ?? undefined,
    },
    {
      key: 'name',
      prompt:
        'What should the workspace be called? I’ll compose the governed name and reserve the URL.',
      kind: 'text',
      placeholder: 'e.g. Project CloudAventa',
      apply: (answer) => ({ name: answer }),
      echo: (answer) => `Call it ${answer}.`,
    },
  ]

  if (spec && !spec.lockedDivisionCode) {
    steps.push({
      key: 'division',
      prompt: 'Which division owns this workspace?',
      kind: 'choice',
      placeholder: 'Search divisions by name or code…',
      choices: divisions.map((d) => ({
        label: `${d.name} (${d.code})`,
        hint: `Short code ${d.code}`,
      })),
      apply: (answer) => {
        const match = answer.match(/\(([^)]+)\)\s*$/)
        return { divisionCode: match ? match[1] : answer }
      },
    })
  }

  if (spec && featureFlags.externalGuestsQuestionEnabled) {
    // Asked for every type, before the label: guest access decides it.
    // Hidden by default (featureFlags.externalGuestsQuestionEnabled): the type answers it.
    steps.push({
      key: 'externalGuests',
      prompt: 'Will external guests need access to this workspace?',
      kind: 'choice',
      placeholder: 'Choose an answer…',
      choices: guestAccessChoices(spec).map((answer) => ({
        label: answer,
        hint:
          answer === 'Yes'
            ? `Guests from named, approved domains · labelled ${spec.guestSensitivity}`
            : 'Internal only',
      })),
      apply: (answer) => guestAccessPatch(spec, answer === 'Yes'),
    })
  }

  // Optional, an admin setting (Settings → "Ask for partner domains"); off,
  // content is shared with existing guest users only.
  if (body.externalGuestAccess && askPartnerDomains) {
    steps.push({
      key: 'guestDomains',
      prompt:
        'Which partner domains should be allowed? Separate multiple domains with commas.',
      kind: 'text',
      placeholder: 'e.g. partner.com, advisers.co.uk',
      apply: (answer) => ({
        guestDomains: answer
          .split(',')
          .map((d) => d.trim())
          .filter(Boolean),
      }),
    })
  }

  if (spec) {
    const guests = Boolean(body.externalGuestAccess)
    // A type with an automatic label (External Collaboration) isn't asked.
    if (asksSensitivity(spec)) steps.push({
      key: 'sensitivity',
      prompt: guests
        ? `Sensitivity label: ${spec.guestSensitivity} — automatically selected because external guest access is enabled.`
        : 'What is the sensitivity classification? This drives the label, encryption and sharing controls.',
      kind: 'choice',
      placeholder: guests ? 'Confirm the label…' : 'Choose a classification…',
      // With guests only the guest label is offered; without, only the standard
      // labels this type permits, so nothing the policy engine rejects.
      choices: sensitivityChoices(spec, body).map((s) => ({
        label: s,
        hint: guests ? 'Automatically selected because external guest access is enabled' : undefined,
      })),
      apply: (answer) => ({
        sensitivity: answer as WorkspaceRequestBody['sensitivity'],
      }),
    })

    // Asked for every type that may hold personal data; the policy engine
    // requires an answer, and "Do not know" is recorded for a privacy review.
    // Where PII may not be stored (External Collaboration) the answer is "No".
    if (asksPersonalData(spec)) steps.push({
      key: 'personalData',
      prompt: 'Will the workspace contain PII/GDPR information?',
      kind: 'choice',
      placeholder: 'Choose an answer…',
      choices: PERSONAL_DATA_CHOICES,
      apply: (answer) => ({
        personalData: answer as WorkspaceRequestBody['personalData'],
      }),
    })

    // Hidden for now (featureFlags.aiReadyQuestionEnabled); the answer is "No" (startBody).
    if (featureFlags.aiReadyQuestionEnabled) {
      steps.push({
        key: 'aiReady',
        prompt: 'Do you want to make this workspace AI-ready?',
        kind: 'choice',
        placeholder: 'Choose an answer…',
        choices: [
          {
            label: 'Yes',
            hint: `Approved AI, Copilot and agents · ROT cleanup ${spec.aiReadyRotCleanup.toLowerCase()}`,
          },
          { label: 'No' },
        ],
        apply: (answer) => ({ aiReady: answer === 'Yes' }),
        note: (answer) => (answer === 'Yes' ? aiReadyNote(spec.aiReadyRotCleanup) : undefined),
      })
    }

    steps.push({
      key: 'fileArchiving',
      prompt: 'Do you want to enable file archiving for this workspace?',
      kind: 'choice',
      placeholder: 'Choose an answer…',
      choices: [
        { label: 'Yes', hint: 'Owners can archive inactive files to Microsoft 365 Archive' },
        { label: 'No', hint: 'Files stay in active storage' },
      ],
      apply: (answer) => ({ fileArchiving: answer === 'Yes' }),
    })
  }

  if (spec?.requiresDealCode) {
    steps.push({
      key: 'dealCode',
      prompt:
        'Which deal code should this site be registered against? Deal sites cannot be provisioned without one.',
      kind: 'text',
      placeholder: 'e.g. GADD-2026-0142',
      apply: (answer) => ({ dealCode: answer }),
      echo: (answer) => `Deal code ${answer}.`,
    })
  }

  // The requester is the primary Business Owner without being asked, and may nominate someone else
  // with Edit (product owner, 21 Dec 2026). It is only a question when they can't be one (a guest,
  // or not in the directory). The secondary Business Owner is mandatory and a different person.
  const eligible = people.filter(nominable)
  const blocked = people.filter((p) => !nominable(p)).map(blockedItem)
  const self = eligible.find((p) => p.upn.toLowerCase() === ACTING_USER.toLowerCase())
  steps.push({
    key: 'primaryOwner',
    preset: self?.upn,
    prompt: self
      ? 'You are the primary Business Owner by default. To nominate someone else, use Edit.'
      : 'Who should be the primary Business Owner?',
    kind: 'choice',
    placeholder: 'Search people by name or email…',
    choices: ownerChoices(eligible),
    people: true,
    unavailable: blocked,
    apply: (answer) => ({ primaryOwner: answer }),
  })

  if (spec?.requiresSecondaryOwner) {
    const primary = people.find((p) => p.upn.toLowerCase() === (body.primaryOwner ?? '').toLowerCase())
    steps.push({
      key: 'secondaryOwner',
      prompt:
        'A secondary Business Owner is required, and must be a different person. Who should it be?' +
        (spec.requiresApproval ? ' Both Business Owners approve the request before anything is created: the primary first, then the secondary.' : ''),
      kind: 'choice',
      placeholder: 'Search people by name or email…',
      choices: eligible
        .filter((p) => p.upn.toLowerCase() !== (body.primaryOwner ?? '').toLowerCase())
        .map((p) => ({ label: p.displayName, value: p.upn, hint: p.upn === ACTING_USER ? `${p.upn} · you` : p.upn })),
      people: true,
      unavailable: [
        ...(primary
          ? [{ label: primary.displayName, hint: primary.upn, reason: 'is already the primary Business Owner, so can’t be the secondary too.' }]
          : []),
        ...blocked,
      ],
      apply: (answer) => ({ secondaryOwner: answer }),
    })
  }

  if (spec?.requiresJustification) {
    steps.push({
      key: 'justification',
      prompt: 'Finally, what is the business justification for this workspace?',
      kind: 'text',
      placeholder: 'e.g. Buy-side advisory mandate for a live transaction.',
      apply: (answer) => ({ justification: answer }),
    })
  }

  return steps
}

/** Someone who can be nominated as a Business Owner: the service says why anyone else can't be
 *  (an external guest, a disabled account, a technical identity, or on the exclusion list), and
 *  refuses them on submission too. */
const nominable = (p: Principal) => !p.guest && !p.nominationBlocked

const blockedItem = (p: Principal): Unavailable => ({
  label: p.displayName,
  hint: p.upn,
  reason: '',
  text: p.nominationBlocked ?? `${p.displayName} is an external guest. Only members of the organisation can be nominated.`,
})

/** `have` with anyone in `found` who isn't there yet; the same list when nobody is new. Everyone is
 *  kept, so a person who can't be nominated is shown with the reason rather than silently missing. */
function withPeople(have: Principal[], found: Principal[]): Principal[] {
  const known = new Set(have.map((p) => p.upn.toLowerCase()))
  const fresh = found.filter((p) => !known.has(p.upn.toLowerCase()) && known.add(p.upn.toLowerCase()))
  return fresh.length ? [...have, ...fresh] : have
}

/** An answer as the person's own reply in the conversation. */
const echoOf = (step: StepDef, answer: string) => (step.echo ? step.echo(answer) : answerLabel(step, answer))

export function LiveCreateFlow({
  seedPrompt,
  initialType,
  onClose,
}: {
  seedPrompt?: string
  /** A type already chosen (the Create Workspace page): the conversation
   *  records it as the first answer and continues from the next question. */
  initialType?: string
  onClose: () => void
}) {
  // Beside the navigation, not over it; navigating anywhere closes the conversation
  // (a submitted request carries on in the background).
  const frame = useFlowFrameStyle()
  const navigate = useShellNavigation()
  useCloseOnNavigate(onClose)
  const [specs, setSpecs] = useState<WorkspaceTypeSpec[]>([])
  const [divisions, setDivisions] = useState<Division[]>([])
  const [people, setPeople] = useState<Principal[]>([])
  const [askPartnerDomains, setAskPartnerDomains] = useState(false)
  const [catalogError, setCatalogError] = useState<string | null>(null)

  const [body, setBody] = useState<WorkspaceRequestBody>(startBody)
  // What has been answered; `body` is these applied in order (lib/create-answers.ts). `answered`
  // guards the very first question, before which the type in `body` is only a placeholder.
  const [answers, setAnswers] = useState<Answers<StepKey>>({})
  const answered = answers.type !== undefined
  // The earlier answer being changed, and its text while it is typed.
  const [editing, setEditing] = useState<StepKey | null>(null)
  const [editDraft, setEditDraft] = useState('')

  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [typing, setTyping] = useState(false)
  const [draft, setDraft] = useState('')
  const [phase, setPhase] = useState<Phase>('loading')

  const [preview, setPreview] = useState<NamePreview | null>(null)
  const [evaluation, setEvaluation] = useState<PolicyEvaluation | null>(null)
  const [request, setRequest] = useState<ProvisioningRequest | null>(null)
  // The provisioned site's real URL, read from the workspace once the run
  // completes. Not the name preview's guess: SharePoint may have adjusted it.
  const [siteUrl, setSiteUrl] = useState<string | null>(null)
  const [siteTitle, setSiteTitle] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  // A retry or discard in flight, so neither can be pressed twice.
  const [recovering, setRecovering] = useState(false)
  const [discardOpen, setDiscardOpen] = useState(false)
  const [discardReason, setDiscardReason] = useState('')
  // True when the last preview/policy call failed, so `evaluation` describes an
  // older, less complete request than the one on screen.
  const [policyStale, setPolicyStale] = useState(false)
  // The request the verdict on screen is for: after a change, nothing can be submitted until the
  // service has checked the new one.
  const [checkedBody, setCheckedBody] = useState<WorkspaceRequestBody | null>(null)

  const idRef = useRef(0)
  const scrollRef = useRef<HTMLDivElement>(null)
  // Held so it can be cancelled on unmount and never outlives the component.
  const advanceTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(
    () => () => {
      if (advanceTimer.current) clearTimeout(advanceTimer.current)
    },
    [],
  )

  const say = useCallback(
    (role: 'assistant' | 'user', text: string, link?: ChatLink, tag?: Pick<ChatMessage, 'step' | 'part'>) => {
      setMessages((m) => [...m, { id: ++idRef.current, role, text, link, ...tag }])
    },
    [],
  )

  const spec = useMemo(
    () => (answered ? (specs.find((s) => s.type === body.workspaceType) ?? null) : null),
    [answered, specs, body.workspaceType],
  )

  const build = useCallback(
    (b: WorkspaceRequestBody, typed: boolean) =>
      buildSteps(b, specs, typed ? (specs.find((s) => s.type === b.workspaceType) ?? null) : null, divisions, people, askPartnerDomains),
    [specs, divisions, people, askPartnerDomains],
  )
  const steps = useMemo(() => build(body, answered), [build, body, answered])
  // The first question without an answer: normally the next one, or one a change opened again.
  const currentStep = steps.find((s) => answers[s.key] === undefined)
  const editingStep = editing ? steps.find((s) => s.key === editing) : undefined

  /** Search the whole directory; whoever is found joins the people already loaded. */
  const searchPeople = useCallback(async (query: string, signal: AbortSignal) => {
    const found = await getUsers(query, signal)
    if (!signal.aborted) setPeople((have) => withPeople(have, found))
    return found.map((p) => p.upn)
  }, [])

  // --- load the catalogue -------------------------------------------------
  useEffect(() => {
    const controller = new AbortController()
    Promise.all([
      getWorkspaceTypes(controller.signal),
      getDivisions(controller.signal),
      getUsers(undefined, controller.signal),
      // The requester is the default owner, so they must be there even in a large directory.
      ACTING_USER ? getUsers(ACTING_USER, controller.signal).catch(() => []) : [],
      // A settings outage shouldn't stop a request: the question stays hidden.
      getFeatureSettings(controller.signal).catch(() => null),
      // Types this person's groups may not create (Settings → Workspace creation restrictions) are left
      // out; the service refuses them anyway, so an outage here only shows them.
      getMyCreationRestrictions(controller.signal).catch(() => ({ blocked: {} as Record<string, string> })),
    ])
      .then(([allTypes, divs, users, self, features, restricted]) => {
        if (controller.signal.aborted) return
        const typeSpecs = allTypes.filter((s) => !restricted.blocked[s.type])
        setSpecs(typeSpecs)
        setDivisions(divs)
        setPeople(withPeople([], [...users, ...self]))
        setAskPartnerDomains(Boolean(features?.askPartnerDomains))
        setPhase('collecting')
        say(
          'assistant',
          'I’ll guide you through provisioning a governed workspace. Every answer is checked against your organisation’s policies as we go.',
        )
        if (seedPrompt?.trim()) say('user', seedPrompt.trim())
        say('assistant', TYPE_QUESTION, undefined, { step: 'type', part: 'question' })
        const chosen = initialType ? typeSpecs.find((s) => s.type === initialType) : undefined
        if (chosen) {
          say('user', `A ${chosen.type.toLowerCase()}.`, undefined, { step: 'type', part: 'answer' })
          if (chosen.selectionNotice) say('assistant', chosen.selectionNotice, undefined, { step: 'type', part: 'note' })
          setBody((b) => ({ ...b, ...typePatch(chosen, chosen.type) }))
          setAnswers({ type: chosen.type })
        }
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return
        setCatalogError(
          cause instanceof ApiError
            ? cause.message
            : 'Could not load the workspace catalogue.',
        )
      })
    return () => controller.abort()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // --- keep the summary panel in step with the request --------------------
  useEffect(() => {
    if (!answered) return
    const controller = new AbortController()
    Promise.all([
      previewName(body, controller.signal),
      policyCheck(body, controller.signal),
    ])
      .then(([namePreview, verdict]) => {
        if (controller.signal.aborted) return
        setPreview(namePreview)
        setEvaluation(verdict)
        setPolicyStale(false)
        setCheckedBody(body)
      })
      .catch(() => {
        if (controller.signal.aborted) return
        // Do not silently keep showing the previous verdict: it was computed
        // for a less complete request, and gating the submit button on it
        // would either block a valid request or admit an invalid one.
        setPolicyStale(true)
      })
    return () => controller.abort()
  }, [body, answered])

  // Scrolls the conversation (not the page) to its end, leaving room for an
  // open answer list so the question being asked stays visible above it.
  const liveSummary = useLiveSummary()
  const { onPopupChange, spacerStyle } = useConversationClearance(
    scrollRef,
    `${messages.length}:${typing}:${phase}`,
  )

  // --- follow a provisioning run ------------------------------------------
  usePolling(
    (signal) => getRequest(request!.id, signal),
    {
      // Also while awaiting approval: the approver decides elsewhere (Approvals,
      // the email or the bell), and the conversation follows.
      enabled: request !== null && (phase === 'provisioning' || phase === 'awaiting-approval'),
      intervalMs: phase === 'awaiting-approval' ? 5000 : undefined,
      done: (value) => value.status !== 'Provisioning' && value.status !== 'Awaiting Approval',
      onUpdate: (value) => {
        setRequest(value)
        if (value.status === 'Awaiting Approval') return
        if (value.status === 'Provisioning') {
          if (phase === 'awaiting-approval') {
            setPhase('provisioning')
            say('assistant', `Approved by ${value.approver ?? 'the approver'}. Provisioning has started.`)
          }
          return
        }
        if (value.status === 'Rejected') {
          setPhase('failed')
          say(
            'assistant',
            `Rejected by ${value.approver ?? 'the approver'}: ${value.error ?? 'no reason given'}. Nothing was created.`,
          )
          return
        }
        if (value.status === 'Completed') {
          setPhase('done')
          if (value.workspaceId) {
            // Best effort: without it the flow still completes, just without the link.
            getWorkspace(value.workspaceId)
              .then((workspace) => {
                if (!workspace.siteUrl) return
                setSiteUrl(workspace.siteUrl)
                setSiteTitle(workspace.displayName)
                // The site by name, linked — not its raw address.
                say('assistant', 'The SharePoint site is ready: ', {
                  href: workspace.siteUrl,
                  label: workspace.displayName,
                })
              })
              .catch(() => undefined)
          }
          // "Fully governed" is only true when every control applied. Saying it
          // over a workspace with an unapplied sensitivity label would be the
          // most damaging sentence this product could print.
          const gaps = value.steps.filter((s) => s.status === 'Skipped')
          if (gaps.length > 0) {
            say(
              'assistant',
              `${value.displayName} is provisioned, but ${gaps.length} governance ` +
                `${gaps.length === 1 ? 'control was' : 'controls were'} not applied: ` +
                `${gaps.map((s) => displayText(s.label)).join(', ')}. It is recorded as being in ` +
                `policy violation until they are resolved.`,
            )
          } else {
            say(
              'assistant',
              `${value.displayName} is provisioned and fully governed. Owners have been notified and the first certification is scheduled.`,
            )
          }
        } else if (value.status === 'Failed') {
          setPhase('failed')
          say('assistant', `Provisioning failed: ${value.error ?? 'unknown error'}`)
        }
      },
      onError: (message) => {
        setActionError(message)
        setPhase('failed')
      },
    },
  )

  function advance(answer: string, step: StepDef) {
    say('user', echoOf(step, answer), undefined, { step: step.key, part: 'answer' })
    const note = step.note?.(answer)
    if (note) say('assistant', note, undefined, { step: step.key, part: 'note' })
    commit({ ...answers, [step.key]: answer })

    setTyping(true)
    if (advanceTimer.current) clearTimeout(advanceTimer.current)
    // The effect below asks the next question when `typing` goes false; `steps` is already
    // recomputed, so a type that adds a deal-code question has grown the list by then.
    advanceTimer.current = setTimeout(() => setTyping(false), 450)
  }

  /** Take these answers, keeping those that still fit; returns the ones kept and the request. */
  function commit(next: Answers<StepKey>) {
    const result = replayAnswers<StepKey, WorkspaceRequestBody>(next, startBody(), build)
    setAnswers(result.answers)
    setBody(result.body)
    return result
  }

  // Until it is submitted, any answer can be changed.
  const canEdit = (phase === 'collecting' || phase === 'ready') && !typing

  function startEdit(key: string) {
    const step = steps.find((s) => s.key === key)
    if (!step || answers[step.key] === undefined) return
    setEditDraft(step.kind === 'text' ? (answers[step.key] ?? '') : '')
    setEditing(step.key)
  }

  /** Replace an earlier answer in place, and ask again only what it made invalid. */
  function saveEdit(value: string) {
    const answer = value.trim()
    if (!editingStep || !answer) return
    const key = editingStep.key
    setEditing(null)
    if (answer === answers[key]) return
    const before = Object.keys(answers) as StepKey[]
    const result = commit({ ...answers, [key]: answer })
    const now = build(result.body, true)
    const dropped = before.filter((k) => result.answers[k] === undefined)
    const askAgain = dropped.filter((k) => now.some((s) => s.key === k))
    const note = editingStep.note?.(answer)
    setActionError(null)
    setMessages((m) => {
      const kept: ChatMessage[] = []
      for (const msg of m) {
        const step = now.find((s) => s.key === msg.step)
        if (msg.part === 'review') continue
        // Questions without an answer now are asked again at the end, if they still apply.
        if (msg.step && (!step || result.answers[step.key] === undefined)) continue
        if (step && msg.part === 'question') kept.push({ ...msg, text: step.prompt })
        else if (step?.key === key && msg.part === 'answer') {
          kept.push({ ...msg, text: echoOf(editingStep, answer) })
          if (note) kept.push({ id: ++idRef.current, role: 'assistant', text: note, step: key, part: 'note' })
        } else if (step?.key === key && msg.part === 'note') continue
        else kept.push(msg)
      }
      return kept
    })
    say('assistant', changeNote(key, answerLabel(editingStep, answer), askAgain, dropped.filter((k) => !askAgain.includes(k))))
    setPhase('collecting')
  }

  /** Return to the first question, keeping the conversation transcript. */
  function restart() {
    if (advanceTimer.current) clearTimeout(advanceTimer.current)
    setBody(startBody())
    setAnswers({})
    setEditing(null)
    setCheckedBody(null)
    // The earlier attempt stays readable, but its answers can't be changed any more.
    setMessages((m) => m.map((msg) => ({ ...msg, step: undefined, part: undefined })))
    setPreview(null)
    setEvaluation(null)
    setRequest(null)
    setSiteUrl(null)
    setSiteTitle(null)
    setActionError(null)
    setPolicyStale(false)
    setPhase('collecting')
    say('assistant', `Let's start again. ${TYPE_QUESTION}`, undefined, { step: 'type', part: 'question' })
  }

  // Ask the next question; when every one has an answer, collection is done.
  useEffect(() => {
    if (phase !== 'collecting' || typing || !answered || editing) return
    if (currentStep) {
      const { key, prompt } = currentStep
      if (!messages.some((m) => m.step === key && m.part === 'question')) {
        say('assistant', prompt, undefined, { step: key, part: 'question' })
        if (currentStep.preset) {
          say('user', echoOf(currentStep, currentStep.preset), undefined, { step: key, part: 'answer' })
          commit({ ...answers, [key]: currentStep.preset })
        }
      }
      return
    }
    setPhase('ready')
    say(
      'assistant',
      'That’s everything I need. Review the governed summary on the right — when you’re happy, I’ll submit it. To correct anything first, use the Edit icon beside that answer.',
      undefined,
      { part: 'review' },
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentStep?.key, messages, typing, phase, answered, editing])

  function handleTextSubmit() {
    const value = draft.trim()
    if (!value || !currentStep || currentStep.kind !== 'text') return
    setDraft('')
    advance(value, currentStep)
  }

  async function handleSubmit() {
    setPhase('submitting')
    setActionError(null)
    try {
      const created = await submitWorkspace(body)
      setRequest(created)
      if (created.status === 'Policy Blocked') {
        setPhase('blocked')
        const reasons = (created.evaluation?.findings ?? [])
          .filter((f) => !f.passed && f.severity === 'Blocking')
          .map((f) => `• ${displayText(f.detail)}`)
          .join('\n')
        say('assistant', `Policy blocked this request:\n${reasons}`)
      } else if (created.status === 'Awaiting Approval') {
        setPhase('awaiting-approval')
        say(
          'assistant',
          'Submitted. Nothing is created until both Business Owners have approved: the primary first, then the secondary.',
        )
      } else {
        setPhase('provisioning')
        say(
          'assistant',
          created.approver === AUTO_APPROVED
            ? `${AUTO_APPROVED}. This environment approves new workspaces automatically, so nobody needs to act. Provisioning now…`
            : 'Submitted. Provisioning now…',
        )
      }
    } catch (cause: unknown) {
      setActionError(
        cause instanceof ApiError ? cause.message : 'Could not submit the request.',
      )
      setPhase('ready')
    }
  }

  /**
   * Run the failed request again from the step that failed.
   *
   * The service reuses what the run already created in Microsoft 365 rather
   * than making a second group, so this is safe to press after any failure.
   */
  async function handleRetry() {
    if (!request) return
    setRecovering(true)
    setActionError(null)
    try {
      const updated = await retryRequest(request.id)
      setRequest(updated)
      setPhase('provisioning')
      say('user', 'Retry.')
      say(
        'assistant',
        'Retrying from the step that failed. Anything already created in Microsoft 365 is reused.',
      )
    } catch (cause: unknown) {
      setActionError(cause instanceof ApiError ? cause.message : 'Could not retry the request.')
    } finally {
      setRecovering(false)
    }
  }

  /** Delete what the failed run created and close the request as Discarded. */
  async function handleDiscard() {
    if (!request) return
    setRecovering(true)
    setActionError(null)
    try {
      const reason = discardReason.trim()
      const updated = await discardRequest(request.id, reason)
      setRequest(updated)
      setDiscardOpen(false)
      setPhase('discarded')
      say('user', reason ? `Discard: ${reason}` : 'Discard.')
      say(
        'assistant',
        'Discarded. What this request created in Microsoft 365 has been deleted. Microsoft 365 ' +
          'can restore it for 30 days, so the site address stays taken until then.',
      )
    } catch (cause: unknown) {
      // A refused delete leaves the request Failed, so the dialog stays open
      // and discarding again picks up where this one stopped.
      setActionError(cause instanceof ApiError ? cause.message : 'Could not discard the request.')
    } finally {
      setRecovering(false)
    }
  }

  // Only a request the service reports as Failed can be retried or discarded.
  // The flow also lands in 'failed' when polling loses contact, and then the
  // run may still be going.
  const canRecover = phase === 'failed' && request?.status === 'Failed'

  const checking = checkedBody !== body && !policyStale
  const showPicker =
    !editing && phase === 'collecting' && !typing && currentStep?.kind === 'choice' && !currentStep.preset
  const showComposer =
    !editing && phase === 'collecting' && !typing && currentStep?.kind === 'text'

  if (catalogError) {
    return (
      <div style={frame} className="fixed inset-y-0 right-0 z-50 flex flex-col bg-background">
        <FlowHeader
          title="Create a workspace"
          subtitle="Governance service unavailable"
          onClose={onClose}
        >
          <Button variant="ghost" size="icon-sm" onClick={onClose} aria-label="Close">
            <X className="size-4" />
          </Button>
        </FlowHeader>
        <div className="flex flex-1 items-center justify-center p-8">
          <div className="max-w-md rounded-xl border border-destructive/20 bg-destructive/5 p-6 text-center">
            <TriangleAlert className="mx-auto mb-3 size-5 text-destructive" aria-hidden />
            <p className="text-sm font-medium text-foreground">
              Could not reach the governance service
            </p>
            <p className="mt-2 text-sm text-muted-foreground">{catalogError}</p>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div style={frame} className="fixed inset-y-0 right-0 z-50 flex flex-col bg-background animate-in fade-in duration-200">
      <FlowHeader
        title="Create a workspace"
        subtitle="Guided by RENORYS · checked by the governance service"
        onClose={onClose}
        badge={
          // Until the first answer the type is a placeholder; don't show it as chosen.
          answered && body.workspaceType ? (
            <span className="ml-2 inline-flex h-8 items-center gap-2 rounded-full border border-border/70 bg-background px-3 text-[13px] font-semibold text-foreground">
              <WorkspaceTypeMark type={body.workspaceType} className="size-5" aria-hidden />
              {body.workspaceType}
            </span>
          ) : undefined
        }
      >
        {liveSummary.available && (
          <Button
            variant="ghost"
            size="sm"
            onClick={liveSummary.toggle}
            aria-pressed={liveSummary.visible}
            className="hidden text-muted-foreground md:inline-flex"
            data-testid="toggle-live-summary"
          >
            <PanelRight data-icon="inline-start" aria-hidden />
            {liveSummary.visible ? 'Hide live summary' : 'Show live summary'}
          </Button>
        )}
        <Button variant="ghost" size="icon-sm" onClick={onClose} aria-label="Close">
          <X className="size-4" />
        </Button>
      </FlowHeader>

      <div className="flex min-h-0 flex-1 bg-muted/30">
        <div className="flex min-w-0 flex-1 flex-col">
          <ScrollArea className="min-h-0 flex-1">
            <div
              ref={scrollRef}
              className="mx-auto flex min-h-full max-w-3xl flex-col gap-5 px-4 pt-8 md:px-8"
              style={spacerStyle}
            >
              {messages.map((msg) => (
                <ChatBubble
                  key={msg.id}
                  role={msg.role}
                  text={msg.text}
                  link={msg.link}
                  onEdit={canEdit && msg.step && msg.part === 'answer' ? () => startEdit(msg.step!) : undefined}
                  editLabel={`Edit the ${ANSWER_NAMES[msg.step ?? '']}`}
                />
              ))}
              {(typing || phase === 'loading') && <TypingBubble />}
            </div>
          </ScrollArea>

          <div className="shrink-0 border-t border-border/70 bg-card px-4 py-4 md:px-8">
            <div className="mx-auto flex max-w-3xl flex-col gap-3">
              {actionError &&
                (isPolicyMessage(actionError) ? (
                  <PolicyError text={actionError} />
                ) : (
                  <p className="rounded-md border border-destructive/20 bg-destructive/5 px-3 py-2 text-sm text-destructive">
                    {actionError}
                  </p>
                ))}

              {editingStep && (
                <div className="flex flex-col gap-2" data-testid="edit-answer">
                  {editingStep.kind === 'choice' ? (
                    <ChoicePicker
                      key={`edit-${editingStep.key}`}
                      choices={editingStep.choices ?? []}
                      placeholder={editingStep.placeholder}
                      onChoose={saveEdit}
                      onPopupChange={onPopupChange}
                      onSearch={editingStep.people ? searchPeople : undefined}
                      unavailable={editingStep.unavailable}
                    />
                  ) : (
                    <InputGroup className="h-auto rounded-xl bg-background">
                      <InputGroupTextarea
                        key={`edit-${editingStep.key}`}
                        value={editDraft}
                        onChange={(e) => setEditDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Escape') setEditing(null)
                          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229) {
                            e.preventDefault()
                            saveEdit(editDraft)
                          }
                        }}
                        aria-label={`New ${ANSWER_NAMES[editingStep.key]}`}
                        placeholder={editingStep.placeholder}
                        className="min-h-11 py-3"
                        autoFocus
                      />
                      <InputGroupAddon align="inline-end">
                        <InputGroupButton
                          variant="default"
                          size="icon-sm"
                          onClick={() => saveEdit(editDraft)}
                          disabled={!editDraft.trim()}
                          aria-label="Save change"
                        >
                          <Check className="size-4" />
                        </InputGroupButton>
                      </InputGroupAddon>
                    </InputGroup>
                  )}
                  {/* Below the picker: its list opens upwards, over anything above it. */}
                  <div className="flex items-center justify-between gap-3 text-sm">
                    <p className="min-w-0 text-muted-foreground">
                      <span className="font-medium text-foreground">Changing the {ANSWER_NAMES[editingStep.key]}.</span>{' '}
                      Currently “{answerLabel(editingStep, answers[editingStep.key] ?? '')}”.
                    </p>
                    <Button variant="ghost" size="sm" onClick={() => setEditing(null)}>
                      Cancel
                    </Button>
                  </div>
                </div>
              )}

              {showPicker && currentStep?.choices && (
                <ChoicePicker
                  // Keyed by step so each question starts with a fresh search.
                  key={currentStep.key}
                  choices={currentStep.choices}
                  placeholder={currentStep.placeholder}
                  onChoose={(value) => advance(value, currentStep)}
                  onPopupChange={onPopupChange}
                  onSearch={currentStep.people ? searchPeople : undefined}
                  unavailable={currentStep.unavailable}
                />
              )}

              {showComposer && (
                <InputGroup className="h-auto rounded-xl bg-background shadow-xs">
                  <InputGroupTextarea
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (
                        e.key === 'Enter' &&
                        !e.shiftKey &&
                        !e.nativeEvent.isComposing &&
                        e.keyCode !== 229
                      ) {
                        e.preventDefault()
                        handleTextSubmit()
                      }
                    }}
                    placeholder={currentStep?.placeholder}
                    className="min-h-12 py-3.5 text-[15px]"
                    autoFocus
                  />
                  <InputGroupAddon align="inline-end">
                    <InputGroupButton
                      variant="default"
                      size="icon-sm"
                      onClick={handleTextSubmit}
                      disabled={!draft.trim()}
                      aria-label="Send"
                    >
                      <ArrowUp className="size-4" />
                    </InputGroupButton>
                  </InputGroupAddon>
                </InputGroup>
              )}

              {phase === 'ready' && !editing && (
                <div className="flex items-center justify-between gap-3">
                  <p className="text-sm text-muted-foreground">
                    {policyStale
                      ? 'Could not confirm the policy verdict — retrying.'
                      : checking
                      ? 'Checking your answers against policy…'
                      : evaluation?.passed
                        ? 'All policy checks passed.'
                        : `${evaluation?.blockingCount ?? 0} policy check(s) failing — see the summary.`}
                  </p>
                  <div className="flex items-center gap-2">
                    {/* Blocking findings are reachable through choices the UI
                        itself offers, so there has to be a way back. Without
                        this the only exit is closing the window. */}
                    <Button variant="ghost" onClick={restart}>
                      Start over
                    </Button>
                    <Button
                      onClick={handleSubmit}
                      disabled={!evaluation?.passed || policyStale || checking || Boolean(preview?.conflicts?.length)}
                    >
                      Provision workspace
                    </Button>
                  </div>
                </div>
              )}

              {phase === 'submitting' && (
                <p className="text-center text-sm text-muted-foreground">
                  Submitting to the governance service…
                </p>
              )}

              {phase === 'awaiting-approval' && (
                <p className="text-sm text-muted-foreground" data-testid="awaiting-approval">
                  {ownerApprovers(body)
                    ? `Awaiting approval from ${ownerApprovers(body)}. Each is told in RENORYS and by email when it is their turn, and approves it under My Tasks → Approvals. This updates on its own.`
                    : 'Awaiting approval from a governance approver, who has been notified and approves it in Approvals. This updates on its own.'}
                </p>
              )}

              {phase === 'provisioning' && (
                <p className="text-center text-sm text-muted-foreground">
                  Provisioning — following progress on the right…
                </p>
              )}

              {(phase === 'awaiting-approval' || phase === 'provisioning' || phase === 'done') && (
                <div className="mt-2 flex flex-wrap items-center justify-center gap-2 text-sm" data-testid="flow-leave">
                  <span className="text-muted-foreground">
                    {phase === 'done' ? 'Done here.' : 'No need to wait here: this carries on in the background.'}
                  </span>
                  <Button variant="outline" size="sm" onClick={() => navigate('my-workspaces')}>
                    My Workspaces
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => navigate('manage-workspace')}>
                    Manage Workspaces
                  </Button>
                </div>
              )}

              {phase === 'blocked' && (
                <div className="flex items-center justify-between gap-3">
                  <p className="text-sm text-destructive">
                    Blocked by policy. Nothing was created.
                  </p>
                  <div className="flex items-center gap-2">
                    <Button variant="outline" onClick={restart}>
                      Start over
                    </Button>
                    <Button variant="ghost" onClick={onClose}>
                      Close
                    </Button>
                  </div>
                </div>
              )}

              {(phase === 'done' || phase === 'failed') && (
                <div className="flex items-center justify-between gap-3">
                  <div className="flex min-w-0 flex-col gap-1">
                    <p
                      className={cn(
                        'flex items-center gap-2 text-sm font-medium',
                        phase === 'done' ? 'text-success' : 'text-destructive',
                      )}
                    >
                      <span
                        className={cn(
                          'flex size-5 items-center justify-center rounded-full',
                          phase === 'done'
                            ? 'bg-success text-success-foreground'
                            : 'bg-destructive text-white',
                        )}
                      >
                        {phase === 'done' ? (
                          <Check className="size-3.5" />
                        ) : (
                          <X className="size-3.5" />
                        )}
                      </span>
                      {phase === 'done' ? 'Workspace provisioned' : request?.status === 'Rejected' ? 'Request rejected' : 'Provisioning failed'}
                    </p>
                    {phase === 'done' && siteUrl && (
                      <a
                        href={siteUrl}
                        target="_blank"
                        rel="noreferrer"
                        data-testid="provisioned-site-url"
                        title={siteUrl}
                        className="inline-flex min-w-0 items-center gap-1 pl-7 text-sm text-primary hover:underline"
                      >
                        <span className="truncate">{siteTitle ?? siteUrl}</span>
                        <ExternalLink className="size-3.5 shrink-0" aria-hidden />
                      </a>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {canRecover && (
                      <>
                        <Button
                          variant="ghost"
                          className="text-destructive hover:text-destructive"
                          onClick={() => {
                            setActionError(null)
                            setDiscardOpen(true)
                          }}
                          disabled={recovering}
                        >
                          <Trash2 className="size-4" />
                          Discard
                        </Button>
                        <Button onClick={handleRetry} disabled={recovering}>
                          <RotateCcw className="size-4" />
                          Retry
                        </Button>
                      </>
                    )}
                    <Button variant="outline" onClick={onClose}>
                      Back to Home
                    </Button>
                  </div>
                </div>
              )}

              {phase === 'discarded' && (
                <div className="flex items-center justify-between gap-3">
                  <p className="text-sm text-muted-foreground">
                    Request discarded. Nothing from it remains provisioned.
                  </p>
                  <div className="flex items-center gap-2">
                    <Button variant="outline" onClick={restart}>
                      Start over
                    </Button>
                    <Button variant="ghost" onClick={onClose}>
                      Back to Home
                    </Button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Configuration (liveSummaryEnabled) decides whether it exists at all;
            the header toggle, whether it is shown. */}
        {liveSummary.visible && (
          <div className="hidden w-[400px] shrink-0 border-l border-border/70 md:block lg:w-[440px]">
            <LiveSummaryPanel
              body={body}
              preview={preview}
              spec={spec}
              evaluation={evaluation}
              request={request}
              editable={canEdit ? Object.keys(answers) : []}
              onEdit={startEdit}
            />
          </div>
        )}
      </div>

      <DiscardDialog
        open={discardOpen}
        onOpenChange={(open) => !recovering && setDiscardOpen(open)}
        request={request}
        reason={discardReason}
        onReasonChange={setDiscardReason}
        onConfirm={handleDiscard}
        busy={recovering}
        error={discardOpen ? actionError : null}
      />
    </div>
  )
}

/** What each provisioned id is, in the words a requester would use. */
const PROVISIONED_LABELS: [key: string, label: string][] = [
  ['group_id', 'Microsoft 365 group, with its SharePoint site'],
  ['team_id', 'Microsoft Teams team'],
  ['owners_group_id', 'Owners access group'],
  ['members_group_id', 'Members access group'],
]

/**
 * Confirms a discard and says exactly what it deletes.
 *
 * Deletion in Microsoft 365 is soft, and that has a consequence a requester
 * will hit straight away: the site address stays reserved for 30 days. Saying
 * so here is cheaper than a support ticket about a name that "should be free".
 */
function DiscardDialog({
  open,
  onOpenChange,
  request,
  reason,
  onReasonChange,
  onConfirm,
  busy,
  error,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  request: ProvisioningRequest | null
  reason: string
  onReasonChange: (value: string) => void
  onConfirm: () => void
  busy: boolean
  error: string | null
}) {
  const provisioned = request?.provisioned ?? {}
  const items = PROVISIONED_LABELS.filter(([key]) => provisioned[key])
  const siteUrl = provisioned.site_url

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent data-testid="discard-dialog">
        <DialogHeader>
          <DialogTitle>Discard {request?.displayName ?? 'this request'}?</DialogTitle>
          <DialogDescription>
            This deletes what the failed run created in Microsoft 365 and closes the request. It
            cannot be retried afterwards.
          </DialogDescription>
        </DialogHeader>

        {items.length > 0 ? (
          <ul className="flex flex-col gap-1.5 rounded-lg border border-border bg-muted/40 p-3 text-xs">
            {items.map(([key, label]) => (
              <li key={key} className="flex flex-col">
                <span className="font-medium text-foreground">{label}</span>
                {key === 'group_id' && siteUrl && (
                  <span className="break-all text-muted-foreground">{siteUrl}</span>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-xs text-muted-foreground">
            The run recorded nothing created in Microsoft 365. RENORYS will still remove anything
            it finds that this request made.
          </p>
        )}

        <p className="text-xs text-muted-foreground">
          Microsoft 365 keeps deleted groups and their sites restorable for 30 days, so the site
          address stays taken until then.
        </p>

        <label className="flex flex-col gap-1.5 text-xs font-medium text-foreground">
          Reason (recorded in the audit log)
          <Textarea
            value={reason}
            onChange={(e) => onReasonChange(e.target.value)}
            maxLength={1000}
            placeholder="Optional"
            disabled={busy}
          />
        </label>

        {error && (
          <p className="rounded-md border border-destructive/20 bg-destructive/5 px-3 py-2 text-xs text-destructive">
            {error}
          </p>
        )}

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={busy}>
            Cancel
          </Button>
          <Button variant="destructive" onClick={onConfirm} disabled={busy}>
            {busy ? 'Discarding…' : 'Discard and delete'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
