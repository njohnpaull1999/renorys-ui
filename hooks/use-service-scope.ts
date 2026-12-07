'use client'

import { useEffect } from 'react'

import { isRenSpacePage } from '@/lib/renspace'

/**
 * Marks the document while a RenSpace page is open, so the RenSpace colour
 * tokens (app/globals.css) apply to the page and to anything it portals to
 * <body> (dialogs, menus, sheets). Removed on every other page, so
 * Administration and the other services keep their own design. Both shells
 * call it with the page they are showing.
 */
export function useServiceScope(activeItem: string) {
  useEffect(() => {
    const root = document.documentElement
    if (isRenSpacePage(activeItem)) root.dataset.service = 'renspace'
    else delete root.dataset.service
    return () => {
      delete root.dataset.service
    }
  }, [activeItem])
}
