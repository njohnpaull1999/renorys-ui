'use client'

import { createContext, useCallback, useContext, useRef } from 'react'

/**
 * Opens the Manage Workspace page — on a given workspace when there is one,
 * otherwise on the first in the list. Both shells (Polaris Modern and Classic)
 * provide it, so a row, a menu or an attention item anywhere can link to the
 * one place a workspace is managed. A no-op outside a shell.
 */
const OpenWorkspace = createContext<(workspaceId?: string | null, view?: string | null) => void>(() => undefined)

export const OpenWorkspaceProvider = OpenWorkspace.Provider
export const useOpenWorkspace = () => useContext(OpenWorkspace)

/** Where the shell last asked the Manage Workspace page to open. */
export interface ManageTarget {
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
