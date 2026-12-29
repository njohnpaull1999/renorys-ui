/**
 * Terms of Use (services/api/app/api/routes/terms.py and administration.py; design:
 * docs/design/customer-branding-email-templates-terms.md, section 5).
 *
 * Two templates: Workspace (accepted by nominated Business Owners) and Guest User (accepted by
 * nominated Guest Sponsors, acknowledged on guest renewal). An approval sent without accepting the
 * current version is refused with 409 and the terms to show (`termsRequiredBy`).
 */

import { ApiError, request, v1 } from '@/lib/api/client'

export type TermsTemplate = 'workspace' | 'guest'

export interface PublishedTerms {
  template: TermsTemplate
  templateName: string
  audience: string
  version: number
  title: string
  /** Formatted text, already cleaned by the service (allow-listed tags, safe links). */
  body: string
  hash: string
  publishedAt: string | null
}

/** What an approval sends to say the person accepted exactly this version. */
export interface TermsAcceptance {
  template: TermsTemplate
  version: number
  hash: string
}

export const acceptanceOf = (t: PublishedTerms): TermsAcceptance => ({ template: t.template, version: t.version, hash: t.hash })

export interface ReaderBranding {
  companyName: string
  brandColour: string
  footerText: string
  supportContact: string
  logo: string | null
}

export const getCurrentTerms = (template: TermsTemplate, signal?: AbortSignal) =>
  request<{ terms: PublishedTerms | null; branding: ReaderBranding }>(v1(`/terms/${template}/current`), { signal })

/** The terms to show when the service refused a decision because they weren't accepted; otherwise null. */
export function termsRequiredBy(cause: unknown): { terms: PublishedTerms; message: string } | null {
  if (!(cause instanceof ApiError) || cause.status !== 409) return null
  const d = (cause.body as { detail?: { termsRequired?: boolean; terms?: PublishedTerms; message?: string } } | undefined)?.detail
  if (!d?.termsRequired || !d.terms) return null
  return { terms: d.terms, message: d.message ?? cause.message }
}

// --- administration (Service Administrators only) ------------------------------------------------

const admin = (p: string) => v1(`/administration${p}`)

export interface TermsVersionSummary {
  version: number
  status: 'Published' | 'Retired'
  title: string
  publishedBy: string | null
  publishedAt: string | null
  reason: string | null
  retiredAt: string | null
}

export interface TermsAdminView {
  template: TermsTemplate
  templateName: string
  audience: string
  draft: { title: string; body: string; updatedBy?: string; updatedAt?: string }
  hasDraft: boolean
  current: PublishedTerms | null
  versions: TermsVersionSummary[]
  placeholders: string[]
  minReason: number
}

export interface TermsAcceptanceRow {
  id: string
  at: string
  upn: string
  name: string
  role: string
  template: TermsTemplate
  templateName: string
  version: number
  hash: string
  workspaceId: string | null
  workspaceName: string | null
  guest: string | null
  requestId: string | null
  context: string
}

export const getTermsOverview = (signal?: AbortSignal) =>
  request<{ templates: TermsAdminView[] }>(admin('/terms'), { signal })
export const getTermsTemplate = (template: TermsTemplate, signal?: AbortSignal) =>
  request<TermsAdminView>(admin(`/terms/${template}`), { signal })
export const saveTermsDraft = (template: TermsTemplate, title: string, body: string) =>
  request<TermsAdminView>(admin(`/terms/${template}`), { method: 'PUT', body: { title, body } })
export const discardTermsDraft = (template: TermsTemplate) =>
  request<TermsAdminView>(admin(`/terms/${template}/draft`), { method: 'DELETE' })
export const publishTerms = (template: TermsTemplate, reason: string) =>
  request<TermsAdminView>(admin(`/terms/${template}/publish`), { method: 'POST', body: { reason } })
export const retireTerms = (template: TermsTemplate, reason: string) =>
  request<TermsAdminView>(admin(`/terms/${template}/retire`), { method: 'POST', body: { reason } })
export const getTermsVersion = (template: TermsTemplate, version: number, signal?: AbortSignal) =>
  request<PublishedTerms & { status: string; reason: string | null }>(admin(`/terms/${template}/versions/${version}`), { signal })

export interface AcceptanceFilters {
  template?: TermsTemplate | ''
  q?: string
  version?: number | null
}

function query(f: AcceptanceFilters, csv = false) {
  const p = new URLSearchParams()
  if (f.template) p.set('template', f.template)
  if (f.q?.trim()) p.set('q', f.q.trim())
  if (f.version) p.set('version', String(f.version))
  if (csv) p.set('format', 'csv')
  const s = p.toString()
  return s ? `?${s}` : ''
}

export const getTermsAcceptances = (f: AcceptanceFilters, signal?: AbortSignal) =>
  request<{ items: TermsAcceptanceRow[] }>(admin(`/terms-acceptances${query(f)}`), { signal })

/** The acceptances CSV path (downloaded with the signed-in user's token). */
export const termsAcceptancesCsvPath = (f: AcceptanceFilters) => admin(`/terms-acceptances${query(f, true)}`)
