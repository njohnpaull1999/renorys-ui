import type { WorkspaceRequestBody, WorkspaceTypeSpec } from '@/lib/api/types'

/**
 * Create-flow rules that turn one answer into others.
 *
 * The rules themselves live in the governance service: each type's spec says
 * which label a workspace with external guests carries (`guestSensitivity`)
 * and which labels apply without guests (`allowedSensitivities`), and the
 * policy engine enforces both. These helpers only apply that spec to the
 * request being built, so the conversation never offers a combination the
 * service would reject.
 */

/** Answering "Will external guests need access?" — sets guests, sharing and label together. */
export function guestAccessPatch(spec: WorkspaceTypeSpec | null, guests: boolean): Partial<WorkspaceRequestBody> {
  return {
    externalGuestAccess: guests,
    externalSharing: guests ? 'Approved Domains' : 'Disabled',
    guestDomains: [],
    // Yes → the guest label replaces whatever was chosen; No → it is removed
    // and one of the standard labels must be chosen.
    sensitivity: guests ? (spec?.guestSensitivity ?? null) : null,
  }
}

/** The guest-access answers a type allows (External Collaboration always has guests). */
export function guestAccessChoices(spec: WorkspaceTypeSpec | null): ('Yes' | 'No')[] {
  if (!spec) return ['Yes', 'No']
  const choices: ('Yes' | 'No')[] = []
  if (spec.allowedExternalSharing.includes('Approved Domains')) choices.push('Yes')
  if (spec.allowedExternalSharing.includes('Disabled')) choices.push('No')
  return choices
}

/** The guest-access answer when the question isn't asked: "No" unless the type only allows guests. */
export function guestAnswerForType(spec: WorkspaceTypeSpec | null): Partial<WorkspaceRequestBody> {
  return guestAccessPatch(spec, !guestAccessChoices(spec).includes('No'))
}

/** The labels the sensitivity question may offer, given the guest-access answer. */
export function sensitivityChoices(spec: WorkspaceTypeSpec | null, body: WorkspaceRequestBody): string[] {
  if (!spec) return []
  if (body.externalGuestAccess) return [spec.guestSensitivity]
  return spec.allowedSensitivities.filter((s) => s !== spec.guestSensitivity)
}

/**
 * What a type answers on its own (spec flags): an automatic label, and "No"
 * for personal data where it may not be stored (External Collaboration).
 */
export function typeRulesPatch(spec: WorkspaceTypeSpec | null | undefined): Partial<WorkspaceRequestBody> {
  return {
    ...(spec?.autoSensitivity ? { sensitivity: spec.defaultSensitivity as WorkspaceRequestBody['sensitivity'] } : {}),
    ...(spec?.personalDataAllowed === false ? { personalData: 'No' as const } : {}),
  }
}

/** Whether the conversation asks for the sensitivity label. */
export const asksSensitivity = (spec: WorkspaceTypeSpec) => !spec.autoSensitivity

/** Whether the conversation asks the PII/GDPR question. */
export const asksPersonalData = (spec: WorkspaceTypeSpec) => spec.personalDataAllowed !== false

/** The ROT cleanup requirement an AI-ready answer brings ("Monthly"), or null. */
export function rotCleanupFor(spec: WorkspaceTypeSpec | null, aiReady: boolean | null | undefined): string | null {
  return aiReady ? (spec?.aiReadyRotCleanup ?? null) : null
}
