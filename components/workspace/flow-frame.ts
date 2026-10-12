'use client'

import { useEffect, type CSSProperties } from 'react'

import { useSidebarOptional } from '@/components/ui/sidebar'

/**
 * The create conversation fills the page beside the navigation, not over it,
 * so the sidebar stays usable: a submitted request carries on in the
 * background while the user goes elsewhere.
 */
export function useFlowFrameStyle(): CSSProperties {
  const sidebar = useSidebarOptional()
  if (!sidebar || sidebar.isMobile) return { left: 0 }
  return { left: sidebar.state === 'collapsed' ? 'var(--sidebar-width-icon)' : 'var(--sidebar-width)' }
}

/** Fired by both shells whenever the user navigates (sidebar, links, the bell). */
export const NAVIGATE_EVENT = 'renorys:navigate'

export function announceNavigation(): void {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(NAVIGATE_EVENT))
}

/** Closes the conversation when the user navigates away from it. */
export function useCloseOnNavigate(onClose: () => void): void {
  useEffect(() => {
    window.addEventListener(NAVIGATE_EVENT, onClose)
    return () => window.removeEventListener(NAVIGATE_EVENT, onClose)
  }, [onClose])
}
