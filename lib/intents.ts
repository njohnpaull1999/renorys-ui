/**
 * The actions offered on the command panel, and how typed text maps to one.
 *
 * These are interface copy rather than data — the labels a user can start
 * from — so they live here rather than being fetched. What each action then
 * *does* comes entirely from the service.
 */

export type Intent = 'create' | 'manage' | 'review' | 'migrate'

export interface SuggestedAction {
  id: string
  label: string
  intent: Intent
}

export const suggestedActions: SuggestedAction[] = [
  { id: 'sa-create', label: 'Create a workspace', intent: 'create' },
  { id: 'sa-manage', label: 'Manage a workspace', intent: 'manage' },
  { id: 'sa-review', label: 'Review access', intent: 'review' },
  { id: 'sa-migrate', label: 'Migrate content', intent: 'migrate' },
  { id: 'sa-gadd', label: 'Create a GADD deal site', intent: 'create' },
  { id: 'sa-five-arrows', label: 'Create a Five Arrows deal site', intent: 'create' },
]

const keywords: { match: string[]; intent: Intent }[] = [
  { match: ['create', 'new', 'set up', 'provision', 'deal site'], intent: 'create' },
  { match: ['manage', 'change', 'edit', 'transfer', 'add member'], intent: 'manage' },
  { match: ['review', 'access', 'certif', 'recertif'], intent: 'review' },
  { match: ['migrat', 'move', 'file share', 'import'], intent: 'migrate' },
]

/**
 * Best-effort keyword routing.
 *
 * Deliberately crude: turning free text into a typed request is the job of a
 * model against the service's schema, which is a later phase. This only picks
 * which flow to open.
 */
export function resolveIntent(input: string): Intent {
  const lower = input.toLowerCase()
  for (const { match, intent } of keywords) {
    if (match.some((k) => lower.includes(k))) return intent
  }
  return 'create'
}
