'use client'

import { useEffect, useSyncExternalStore } from 'react'
import { Palette } from 'lucide-react'

import {
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
} from '@/components/ui/dropdown-menu'

/**
 * The two PolarisX themes. Each is a full set of screens, not only colours:
 *
 * - **Polaris Classic**: the interface as released on polaris.renit.co.uk
 *   (`components/classic/`, the `origin/master` versions).
 * - **Polaris Modern**: the redesign (`components/`), the default.
 *
 * Both use the same API and data. The choice is a per-browser preference
 * (localStorage), and `<html data-ui>` carries it for the Classic colour
 * overrides in app/globals.css.
 */

export type UiTheme = 'classic' | 'modern'

export const UI_THEMES: { id: UiTheme; label: string; hint: string }[] = [
  { id: 'classic', label: 'RENORYS Classic', hint: 'The original RENORYS interface' },
  { id: 'modern', label: 'RENORYS Modern', hint: 'The redesigned interface' },
]

const KEY = 'polaris-ui-theme'
// Modern unless the browser has chosen otherwise (Workspaces V1 final refinements, section 6): a
// browser that had never chosen opened Classic, so the same person saw a different, longer interface
// on another computer, whoever signed in. A browser that chose Classic keeps it.
const DEFAULT: UiTheme = 'modern'
const listeners = new Set<() => void>()

function read(): UiTheme {
  try {
    const v = window.localStorage.getItem(KEY)
    return v === 'modern' || v === 'classic' ? v : DEFAULT
  } catch {
    return DEFAULT
  }
}

export function setUiTheme(theme: UiTheme) {
  try {
    window.localStorage.setItem(KEY, theme)
  } catch {
    // Storage blocked: the choice lasts for this page only.
  }
  document.documentElement.dataset.ui = theme
  listeners.forEach((l) => l())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  const onStorage = (e: StorageEvent) => e.key === KEY && listener()
  window.addEventListener('storage', onStorage)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('storage', onStorage)
  }
}

/** The current theme; null until the browser's preference has been read. */
export function useUiTheme(): UiTheme | null {
  const theme = useSyncExternalStore(subscribe, read, () => null)
  useEffect(() => {
    if (theme) document.documentElement.dataset.ui = theme
  }, [theme])
  return theme
}

/** The theme choice, as a group for an account dropdown menu. */
export function ThemeMenuGroup() {
  const theme = useUiTheme() ?? DEFAULT
  return (
    <DropdownMenuGroup>
      <DropdownMenuLabel className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
        <Palette className="size-3.5" aria-hidden />
        Theme
      </DropdownMenuLabel>
      <DropdownMenuRadioGroup value={theme} onValueChange={(v) => setUiTheme(v as UiTheme)}>
        {UI_THEMES.map((t) => (
          <DropdownMenuRadioItem key={t.id} value={t.id} closeOnClick>
            <span className="flex flex-col">
              <span>{t.label}</span>
              <span className="text-xs text-muted-foreground">{t.hint}</span>
            </span>
          </DropdownMenuRadioItem>
        ))}
      </DropdownMenuRadioGroup>
    </DropdownMenuGroup>
  )
}
