/**
 * Customer Branding and Email Templates (services/api/app/api/routes/administration.py; design:
 * docs/design/customer-branding-email-templates-terms.md, sections 4 and 6). Service Administrators
 * only: the API checks every request.
 */

import { request, v1 } from '@/lib/api/client'

const base = (p: string) => v1(`/administration${p}`)

export interface BrandingLogo {
  contentType: string
  width: number
  height: number
  size: number
  dataUrl: string
}

export interface Branding {
  configured: boolean
  companyName: string
  defaultCompanyName: string
  brandColour: string
  defaultBrandColour: string
  headerText: string
  footerText: string
  supportContact: string
  logo: BrandingLogo | null
  sentBy: string
  updatedBy: string | null
  updatedAt: string | null
  limits: {
    companyName: number
    headerText: number
    footerText: number
    supportContact: number
    logoBytes: number
    logoWidth: number
    logoHeight: number
    minContrast: number
  }
}

export interface BrandingInput {
  companyName: string
  brandColour: string
  headerText: string
  footerText: string
  supportContact: string
  logo?: { contentType: string; data: string } | null
  removeLogo?: boolean
}

export const getBranding = (signal?: AbortSignal) => request<Branding>(base('/branding'), { signal })
export const saveBranding = (body: BrandingInput) => request<Branding>(base('/branding'), { method: 'PUT', body })
export const restoreDefaultBranding = () => request<Branding>(base('/branding'), { method: 'DELETE' })

export interface EmailTemplateSummary {
  kind: string
  label: string
  recipients: string
  customised: boolean
  updatedAt: string | null
}

export interface EmailTemplatesOverview {
  families: { family: string; templates: EmailTemplateSummary[] }[]
  emailOn: boolean
}

export interface EmailTemplate {
  kind: string
  family: string
  label: string
  recipients: string
  customised: boolean
  subject: string
  body: string
  defaultSubject: string
  defaultBody: string
  version: number
  updatedBy: string | null
  updatedAt: string | null
  fields: { name: string; description: string }[]
  emailOn: boolean
  testsPerHour: number
}

export interface EmailPreview {
  subject: string
  html: string
  text: string
  from: string | null
  /** The same email for a recipient whose directory entry records no first or last name. */
  withoutNames?: { subject: string; html: string; text: string }
}

export const getEmailTemplates = (signal?: AbortSignal) => request<EmailTemplatesOverview>(base('/email-templates'), { signal })
export const getEmailTemplate = (kind: string, signal?: AbortSignal) =>
  request<EmailTemplate>(base(`/email-templates/${encodeURIComponent(kind)}`), { signal })
export const saveEmailTemplate = (kind: string, subject: string, body: string) =>
  request<EmailTemplate>(base(`/email-templates/${encodeURIComponent(kind)}`), { method: 'PUT', body: { subject, body } })
export const restoreDefaultEmailTemplate = (kind: string) =>
  request<EmailTemplate>(base(`/email-templates/${encodeURIComponent(kind)}`), { method: 'DELETE' })
export const previewEmailTemplate = (kind: string, draft: { subject?: string; body?: string }) =>
  request<EmailPreview>(base(`/email-templates/${encodeURIComponent(kind)}/preview`), { method: 'POST', body: draft })
export const sendTestEmail = (kind: string, draft: { subject?: string; body?: string }) =>
  request<{ sentTo: string; remainingThisHour: number }>(base(`/email-templates/${encodeURIComponent(kind)}/test`), {
    method: 'POST',
    body: draft,
  })
