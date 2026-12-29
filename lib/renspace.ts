/**
 * The customer-facing name of the RENORYS workspace governance service: "Workspaces".
 *
 * It was shown as "RenSpace" for a time; the product owner deferred that branding (Workspaces V1
 * final refinements, section 2), so the module is "Workspaces" again. The identifiers below
 * (`RENSPACE`, `renspace`, `/me/renspace`) are internal and keep their names.
 *
 * RenSpace is a label and a visual identity, not a separate product: the
 * service behind it is still the `workspace` module, its roles are still the
 * "Workspace Governance" roles, and its APIs, records and commercial
 * entitlement identifiers are unchanged (docs/specs/RENSPACE-V1-SPECIFICATION.md
 * section 3). Everything that names the service to a customer reads the name
 * from here, so the capitalisation is written once.
 */

import type { ModuleId } from '@/lib/api/entitlements'

export const RENSPACE = {
  /** Always this capitalisation. */
  name: 'Workspaces',
  tagline: 'Your workspaces. Every stage. One place.',
  description: 'Create, request, approve, manage, recertify and govern your Microsoft 365 workspaces.',
  attribution: 'Powered by RENORYS',
  strapline: 'Create. Govern. Protect.',
  ownership: 'Business ownership without native administrative privileges.',
  /** The workspace lifecycle. A statement of scope, not six menu items. */
  lifecycle: ['Create', 'Request', 'Approve', 'Manage', 'Recertify', 'Govern'],
} as const

/** The RenSpace landing page (the navigation group itself opens it). */
export const RENSPACE_HOME = 'renspace'

/** The module RenSpace is the customer-facing name of. */
export const RENSPACE_MODULE: ModuleId = 'workspace'

/**
 * Pages that carry the RenSpace identity (its colour tokens). The workspace
 * module's pages, plus My Requests, which lives in the RenSpace navigation.
 * Administration pages are not in it, even those that configure workspace
 * governance: Administration keeps its own design.
 */
const RENSPACE_PAGES: ReadonlySet<string> = new Set([
  RENSPACE_HOME,
  'my-workspaces',
  'create-workspace',
  'find-access',
  'my-tasks',
  'my-requests',
  'approvals',
  'access-reviews',
  'guest-access',
  'guest-users',
  'guest-renewal',
  'workspace-renewal',
  'manage-workspace',
  'certifications',
  'recertify-renew',
  'policy-violations',
  'taxonomy',
])

/**
 * My Tasks holds My Requests and Approvals. Their addresses still open it (on the matching tab), and
 * the navigation shows My Tasks as the current page for each. Access Reviews is also a tab of My
 * Tasks, but its address opens the Access Reviews page under SharePoint & Teams Governance.
 */
const TASK_PAGES: ReadonlySet<string> = new Set(['my-requests', 'approvals'])

/** The navigation entry a page belongs under: itself, except the pages My Tasks now holds. */
export function navPageOf(id: string): string {
  return TASK_PAGES.has(id) ? 'my-tasks' : id
}

export function isRenSpacePage(id: string): boolean {
  return RENSPACE_PAGES.has(id)
}

/**
 * The name a service is shown under to a customer, given the API's own label.
 * Only the workspace module is renamed; Administration (Service Management,
 * Licensing, Users & Access) keeps the API's label and role names, which are
 * the commercial entitlement's.
 */
export function customerServiceLabel(module: string, apiLabel: string): string {
  return module === RENSPACE_MODULE ? RENSPACE.name : apiLabel
}

/**
 * A page asking My Workspaces to open on one of its tabs (the landing page's
 * "Sites I own" card). Read by the panel as it mounts; it lapses after a few
 * seconds, so opening My Workspaces from the navigation later shows All
 * Workspaces as usual.
 */
let requestedView: { view: string; at: number } | null = null

export function openMyWorkspacesOn(view: string) {
  requestedView = { view, at: Date.now() }
}

export function requestedMyWorkspacesView(): string | null {
  return requestedView && Date.now() - requestedView.at < 3000 ? requestedView.view : null
}
