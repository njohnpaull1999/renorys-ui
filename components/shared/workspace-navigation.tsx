'use client'

import { createContext, useCallback, useContext, useRef } from 'react'

import type { ReviewScope } from '@/components/shared/governance/review-scope-list'

/**
 * Opens the Manage Workspace page — on a given workspace when there is one,
 * otherwise on the first in the list. Both shells (Polaris Modern and Classic)
 * provide it, so a row, a menu or an attention item anywhere can link to the
 * one place a workspace is managed. A no-op outside a shell.
 */
const OpenWorkspace = createContext<
  (workspaceId?: string | null, view?: string | null, options?: ManageOptions) => void
>(() => undefined)

export const OpenWorkspaceProvider = OpenWorkspace.Provider
export const useOpenWorkspace = () => useContext(OpenWorkspace)

/**
 * Opening a workspace to put something right: the tab and the action to open there (e.g. the
 * ownership change for Nominate Business Owner), and the page (view id) to return to afterwards.
 */
export interface ManageOptions {
  tab?: string | null
  action?: string | null
  returnTo?: string | null
  /** Opened from Access Reviews: the list shows that review list (its tab and search), not every workspace. */
  reviewScope?: ReviewScope | null
}

/** Where a corrective action returns to, by view id. `access-reviews` and `approvals` open their My Tasks tab. */
export const RETURN_LABELS: Record<string, string> = {
  'policy-violations': 'Policy Violations',
  'access-reviews': 'My Tasks',
  approvals: 'My Tasks',
  'my-tasks': 'My Tasks',
  'workspace-oversight': 'Workspace Renewal & Ownership',
}

/** Where the shell last asked the Manage Workspace page to open. */
export interface ManageTarget extends ManageOptions {
  workspaceId: string | null
  /** One of the person's site and Team views (`/me/workspaces`) to open on, instead of the RENORYS list. */
  view?: string | null
  /** Bumped on every request, so asking for the same workspace again reselects it. */
  key: number
}

/**
 * A ref for the list entry of the workspace a page was opened on: brings it
 * into view once, when it first renders, and never again — so it doesn't
 * fight the user scrolling the list afterwards.
 */
export function useScrollIntoViewOnce() {
  const done = useRef(false)
  return useCallback((element: HTMLElement | null) => {
    if (!element || done.current) return
    done.current = true
    element.scrollIntoView({ block: 'nearest' })
  }, [])
}
