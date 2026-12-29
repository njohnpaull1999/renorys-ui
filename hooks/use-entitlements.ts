'use client'

import { useEffect, useState } from 'react'

import { isApiConfigured } from '@/lib/api/client'
import { getMyEntitlements, type ModuleId, type MyEntitlements } from '@/lib/api/entitlements'

/**
 * The signed-in person's RENORYS entitlements, read once per page load and
 * shared by the navigation and the pages (both themes).
 *
 * `null` while loading, without an API, or when an older API has no
 * `/me/entitlements`: the navigation then shows everything it showed before,
 * and the API still refuses what isn't allowed.
 */
let shared: Promise<MyEntitlements | null> | null = null
const listeners = new Set<(e: MyEntitlements | null) => void>()

/** Re-read this often while a page is open, so a revoked or expired assignment reaches open sessions. */
const REFRESH_MS = 5 * 60 * 1000
/** After a failed read, try again this soon. */
const RETRY_MS = 15 * 1000

/**
 * What the navigation shows when the API is there but the entitlements couldn't be read
 * (network, sign-in still completing, a cold start): nothing but Home and the notice.
 * Failing open here showed every module to people with none (UAT finding, 2026-12-06).
 */
function unverified(): MyEntitlements {
  return {
    modules: [], adminModules: [], administrator: false, platformAdmin: false, breakGlass: false,
    licensingAdmin: false, enforced: true, sources: {}, graceModules: [], allModules: [], permissions: [],
    unverified: "Your RENORYS access couldn't be checked just now.", serviceAdmin: false,
  }
}

let retry: ReturnType<typeof setTimeout> | null = null

function load(): Promise<MyEntitlements | null> {
  if (!isApiConfigured) return Promise.resolve(null)
  shared ??= getMyEntitlements().catch(() => {
    // Don't keep the failure: read again shortly and tell everyone what came back.
    if (!retry) retry = setTimeout(() => { retry = null; forgetEntitlements() }, RETRY_MS)
    return unverified()
  })
  return shared
}

if (typeof window !== 'undefined' && isApiConfigured) {
  setInterval(() => forgetEntitlements(), REFRESH_MS)
}

/** Read entitlements again (after an administrator changes assignments). */
export function forgetEntitlements() {
  shared = null
  if (listeners.size === 0) return
  void load().then((e) => listeners.forEach((fn) => fn(e)))
}

export function useEntitlements(): MyEntitlements | null {
  return useEntitlementsState().value
}

/**
 * Entitlements and whether they've been read yet, for pages that must not
 * start loading anything (Home) until they know what the person may use.
 */
export function useEntitlementsState(): { value: MyEntitlements | null; loaded: boolean } {
  const [state, setState] = useState<{ value: MyEntitlements | null; loaded: boolean }>({
    value: null,
    loaded: !isApiConfigured,
  })
  useEffect(() => {
    let live = true
    const set = (value: MyEntitlements | null) => setState({ value, loaded: true })
    listeners.add(set)
    void load().then((e) => live && set(e))
    return () => {
      live = false
      listeners.delete(set)
    }
  }, [])
  return state
}

/**
 * Administration pages and whose administration each is. A module
 * administrator sees only their modules' pages; `platform` pages are for
 * platform administrators. Licensing has its own rule.
 */
const ADMIN_PAGES: Record<string, ModuleId | 'platform'> = {
  // Central configuration: Service Administrators (and platform administrators), never Workspaces
  // Administrators as such (the API agrees).
  templates: 'platform',
  policies: 'platform',
  taxonomy: 'platform',
  // Workspace operations: Workspaces Administrators.
  'workspace-registration': 'workspace',
  'ownership-reconciliation': 'workspace',
  'workspace-oversight': 'workspace',
  'access-governance': 'workspace',
  // AI & Platform administration: central configuration, Service Administrators only (not Agents administrators).
  'ai-platform-admin': 'platform',
  audit: 'platform',
  settings: 'platform',
  'all-requests': 'platform',
}

/**
 * The permission the API requires for an Administration page (by page, else by module). With licence
 * enforcement on or off, those pages are offered only to someone who holds it (or administers the module,
 * or is a platform administrator): turning licence enforcement off relaxes which services a person has,
 * never RBAC.
 */
const ADMIN_PAGE_PERMISSION: Record<string, string> = {
  workspace: 'workspace.inventory.manage',
}

/** RENORYS Administration: the customer's Service Administrators (the API checks each request). */
const SERVICE_ADMIN_PAGES = ['administration', 'service-management', 'users-access', 'licence-management', 'customer-branding', 'email-templates', 'terms-of-use', 'governance-reports']

/** A RENORYS Service Administrator: an explicit assignment only. Deployment administrators
 *  (GOVERNANCE_ADMINS, provider level) are not Service Administrators by being listed (the API agrees). */
export function isServiceAdmin(e: MyEntitlements | null): boolean {
  return !!e?.serviceAdmin
}

/** Power Platform governance across the tenant: Environment Governance administrators (the API agrees). */
const PP_GOVERNANCE_PAGES = ['pp-access-reviews', 'pp-certifications', 'pp-recertify-renew']

/** Copilot and AI Foundry governance: tenant-wide figures for Copilot Governance administrators. */
function isTenantWidePage(id: string): boolean {
  return id.startsWith('copilot-') || id.startsWith('foundry-')
}

/** The RENORYS module a page belongs to; `admin` for Administration; none for shared pages. */
export function moduleOfPage(id: string): ModuleId | 'admin' | 'licensing' | 'service-admin' | null {
  if (SERVICE_ADMIN_PAGES.includes(id)) return 'service-admin'
  if (id === 'licensing') return 'licensing'
  if (id in ADMIN_PAGES) return 'admin'
  if (id.startsWith('pp-')) return 'environments'
  if (id.startsWith('copilot-')) return 'copilot'
  if (id.startsWith('ai-') || id.startsWith('agent-') || id.startsWith('foundry-')) return 'agents'
  if (id.startsWith('migration') || id === 'rot-detection') return 'migration'
  if (id === 'archive-restore' || id.startsWith('blob-')) return 'archive'
  // RenSpace is the customer-facing name of the workspace module: its landing page, Guest Users, the
  // guest and workspace renewals and Guest Access too.
  if (['renspace', 'guest-users', 'guest-renewal', 'workspace-renewal', 'guest-access', 'my-workspaces', 'create-workspace',
       'manage-workspace', 'find-access', 'access-reviews', 'certifications', 'policy-violations', 'approvals',
       'recertify-renew'].includes(id)) return 'workspace'
  return null
}

/**
 * Whether the navigation offers a page. Unknown entitlements (loading, older
 * API) show it, as before. Licence enforcement decides the services a person has; Administration
 * pages are limited to their administrators whether it is on or off (the API agrees).
 */
export function canSeePage(id: string, e: MyEntitlements | null): boolean {
  // Only without an API (local demo) or an older API: then the API refuses what isn't allowed.
  if (!e) return true
  const m = moduleOfPage(id)
  if (m === 'service-admin') return isServiceAdmin(e)
  if (m === 'licensing') return e.licensingAdmin || e.platformAdmin || (e.permissions?.includes('platform.identity.view') ?? false)
  if (m && m !== 'admin' && (e.inactiveModules ?? []).includes(m)) return false
  // All Requests: Service Administrators (every service) and each service's administrators (theirs).
  if (id === 'all-requests')
    return e.platformAdmin || isServiceAdmin(e) || e.adminModules.length > 0 || (e.permissions ?? []).includes('workspace.inventory.manage')
  // Audit: the platform history (Service Administrators, auditors) or the operational one (Workspaces Administrators).
  if (id === 'audit')
    return (
      e.platformAdmin ||
      isServiceAdmin(e) ||
      e.adminModules.includes('workspace') ||
      (e.permissions ?? []).some((p) => p === 'platform.audit.view' || p === 'workspace.inventory.manage')
    )
  // Central configuration and tenant-wide pages: the API serves them to Service Administrators only.
  if (ADMIN_PAGES[id] === 'platform') return e.platformAdmin || isServiceAdmin(e)
  if (isTenantWidePage(id)) return e.platformAdmin || e.adminModules.includes('copilot')
  if (PP_GOVERNANCE_PAGES.includes(id)) return e.platformAdmin || e.adminModules.includes('environments')
  if (m === 'admin') {
    if (e.platformAdmin) return true
    const owner = ADMIN_PAGES[id] as ModuleId
    if (e.adminModules.includes(owner)) return true
    const needed = ADMIN_PAGE_PERMISSION[id] ?? ADMIN_PAGE_PERMISSION[owner]
    return !!needed && (e.permissions ?? []).includes(needed)
  }
  if (m) return e.modules.includes(m)
  return true
}

/** Enforced and nothing assigned: the person sees the "no services" message instead of pages. */
export function hasNoServices(e: MyEntitlements | null): boolean {
  return !!e && e.enforced && e.modules.length === 0 && !e.administrator && !e.licensingAdmin && !isServiceAdmin(e)
}

/**
 * Whether the person holds a RENORYS permission at any scope (Phase 7 roles).
 *
 * For showing or hiding controls only: the API checks the permission, and the
 * scope against the resource, on every request. Unknown entitlements (loading,
 * or an older API without permissions) answer true, as the navigation does.
 */
export function can(e: MyEntitlements | null, permission: string): boolean {
  if (!e || !e.permissions) return true
  return e.platformAdmin || e.permissions.includes(permission)
}

/**
 * Whether the permission is held beyond the person's own resources (tenant,
 * division, workspace, job or storage scope): the controls that act on other
 * people's resources.
 */
export function canBeyondOwn(e: MyEntitlements | null, permission: string): boolean {
  if (!e || !e.permissions) return true
  if (e.platformAdmin) return true
  return (e.scopes?.[permission] ?? []).some((s) => s !== 'own')
}

/** Whether the permission is held tenant-wide. */
export function canTenantWide(e: MyEntitlements | null, permission: string): boolean {
  if (!e || !e.permissions) return true
  if (e.platformAdmin) return true
  return (e.scopes?.[permission] ?? []).includes('tenant')
}
