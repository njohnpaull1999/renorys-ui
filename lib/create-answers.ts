/**
 * Changing earlier answers in the create-workspace conversation (UAT usability finding, 21 Dec 2026).
 *
 * The request is always the result of applying the answers in order, so changing one replays the
 * rest over it: an answer that still fits is kept, one whose question is gone or that is no longer
 * offered is dropped, and its question (if there still is one) is asked again. Nothing is judged
 * here: the policy checks, the governed name and its address come from the service every time.
 */

export interface AnswerChoice {
  label: string
  /** What is stored, when it isn't the label (a person's sign-in address). */
  value?: string
}

export interface AnswerStep<K extends string, Body> {
  key: K
  kind: 'choice' | 'text'
  choices?: AnswerChoice[]
  apply: (answer: string) => Partial<Body>
}

export type Answers<K extends string> = Partial<Record<K, string>>

export const valueOf = (choice: AnswerChoice) => choice.value ?? choice.label

/** An answer in the words it was chosen by. */
export const answerLabel = (step: { choices?: AnswerChoice[] } | undefined, answer: string) =>
  step?.choices?.find((c) => valueOf(c) === answer)?.label ?? answer

/** The request these answers make, and the answers that still stand. `build` lists the questions for
 *  a request; its second argument says whether the type (the first question) is answered yet. */
export function replayAnswers<K extends string, Body extends object>(
  answers: Answers<K>,
  start: Body,
  build: (body: Body, typed: boolean) => AnswerStep<K, Body>[],
): { body: Body; answers: Answers<K> } {
  let body = start
  const kept: Answers<K> = {}
  for (let i = 0; ; i++) {
    // Rebuilt each time: an answer decides which questions follow it, and what they offer.
    const step = build(body, 'type' in kept)[i]
    if (!step) return { body, answers: kept }
    const answer = answers[step.key]
    if (answer === undefined) continue
    if (step.kind === 'choice' && !step.choices?.some((c) => valueOf(c) === answer)) continue
    body = { ...body, ...step.apply(answer) }
    kept[step.key] = answer
  }
}

/** What each question is about, for "Edit …" and for saying what changed. */
export const ANSWER_NAMES: Record<string, string> = {
  type: 'workspace type',
  name: 'workspace name',
  division: 'division',
  externalGuests: 'external guests answer',
  guestDomains: 'partner domains',
  sensitivity: 'sensitivity classification',
  personalData: 'PII/GDPR answer',
  aiReady: 'AI-ready answer',
  fileArchiving: 'file archiving answer',
  dealCode: 'deal code',
  primaryOwner: 'primary Business Owner',
  secondaryOwner: 'secondary Business Owner',
  justification: 'business justification',
}

/** The live summary's rows that are answers, and the question each one belongs to. */
export const SUMMARY_ANSWERS: Record<string, string> = {
  'Workspace type': 'type',
  Name: 'name',
  Division: 'division',
  Sensitivity: 'sensitivity',
  'PII/GDPR data': 'personalData',
  'Primary owner': 'primaryOwner',
  'Secondary owner': 'secondaryOwner',
  'External guests': 'externalGuests',
  'Guest access policy': 'guestDomains',
  'AI-ready': 'aiReady',
  'File archiving': 'fileArchiving',
  'Deal code': 'dealCode',
}

const list = (keys: string[]) => {
  const names = keys.map((k) => ANSWER_NAMES[k] ?? k)
  return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}

/** What the assistant says after a change. */
export function changeNote(key: string, answer: string, askAgain: string[], notNeeded: string[]): string {
  return [
    `Updated the ${ANSWER_NAMES[key] ?? key} to “${answer}”.`,
    askAgain.length ? `Your earlier choice for the ${list(askAgain)} no longer fits, so I’ll ask again.` : '',
    notNeeded.length ? `No longer needed: ${list(notNeeded)}.` : '',
    'Your other answers are kept, and the governed name and policy checks are worked out again.',
  ]
    .filter(Boolean)
    .join(' ')
}
