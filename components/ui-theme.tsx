'use client'

import { useEffect, useSyncExternalStore } from 'react'
import { Moon, Palette, Sun } from 'lucide-react'

import {
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
} from '@/components/ui/dropdown-menu'

/**
 * The RENORYS themes. Classic and Modern are each a full set of screens, not only colours:
 *
 * - **RENORYS Classic**: the interface as released on polaris.renit.co.uk
 *   (`components/classic/`, the `origin/master` versions).
 * - **RENORYS Modern**: the redesign (`components/`), the default.
 * - **Signature Light** and **Signature Dark**: optional looks on the Modern screens, the same
 *   components, logic and navigation, with their own colours, typeface and lettering beside the
 *   RENORYS shield (docs/design/signature-themes.md). Only colour and branding differ.
 *
 * All use the same API and data. The choice is a per-browser preference (localStorage, the same key
 * as before, so an earlier choice of Classic or Modern is kept). `<html data-ui>` carries the set of
 * screens (`classic` or `modern`; a Signature theme is `modern`), and `<html data-signature>`
 * (`light` or `dark`) only while a Signature theme is chosen, for its overrides in app/globals.css.
 */

/** The set of screens: what every component that differs between Classic and Modern asks for. */
export type UiTheme = 'classic' | 'modern'

/** The chosen theme. */
export type ThemeChoice = UiTheme | 'signature-light' | 'signature-dark'

export const UI_THEMES: { id: ThemeChoice; label: string; hint: string }[] = [
  { id: 'classic', label: 'RENORYS Classic', hint: 'The original RENORYS interface' },
  { id: 'modern', label: 'RENORYS Modern', hint: 'The redesigned interface' },
  { id: 'signature-light', label: 'Signature Light', hint: 'Modern, in the Signature colours' },
  { id: 'signature-dark', label: 'Signature Dark', hint: 'Modern, in the Signature dark colours' },
]

const KEY = 'polaris-ui-theme'
// Modern unless the browser has chosen otherwise (Workspaces V1 final refinements, section 6): a
// browser that had never chosen opened Classic, so the same person saw a different, longer interface
// on another computer, whoever signed in. A browser that chose Classic keeps it.
const DEFAULT: ThemeChoice = 'modern'
const CHOICES: readonly string[] = UI_THEMES.map((t) => t.id)
const listeners = new Set<() => void>()

function read(): ThemeChoice {
  try {
    const v = window.localStorage.getItem(KEY)
    return v && CHOICES.includes(v) ? (v as ThemeChoice) : DEFAULT
  } catch {
    return DEFAULT
  }
}

/** The set of screens a theme uses. */
export function screensOf(choice: ThemeChoice): UiTheme {
  return choice === 'classic' ? 'classic' : 'modern'
}

/** `light` or `dark` for a Signature theme, otherwise null. */
export function signatureOf(choice: ThemeChoice): 'light' | 'dark' | null {
  return choice === 'signature-light' ? 'light' : choice === 'signature-dark' ? 'dark' : null
}

/** The document attributes for a theme (the same as the script in app/layout.tsx sets before paint). */
function apply(choice: ThemeChoice) {
  const root = document.documentElement
  root.dataset.ui = screensOf(choice)
  const signature = signatureOf(choice)
  if (signature) root.dataset.signature = signature
  else delete root.dataset.signature
  root.classList.toggle('dark', signature === 'dark')
}

export function setUiTheme(theme: ThemeChoice) {
  try {
    window.localStorage.setItem(KEY, theme)
  } catch {
    // Storage blocked: the choice lasts for this page only.
  }
  apply(theme)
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

/** The chosen theme; null until the browser's preference has been read. */
export function useThemeChoice(): ThemeChoice | null {
  const choice = useSyncExternalStore(subscribe, read, () => null)
  useEffect(() => {
    if (choice) apply(choice)
  }, [choice])
  return choice
}

/** The set of screens (`classic` or `modern`); null until the browser's preference has been read. */
export function useUiTheme(): UiTheme | null {
  const choice = useThemeChoice()
  return choice ? screensOf(choice) : null
}

/**
 * Switches between Signature Light and Signature Dark, in the top bar while a Signature theme is
 * chosen. Nothing otherwise: Classic and Modern are unchanged.
 */
export function SignatureModeSwitch() {
  const choice = useThemeChoice()
  const signature = choice ? signatureOf(choice) : null
  if (!signature) return null
  const next: ThemeChoice = signature === 'dark' ? 'signature-light' : 'signature-dark'
  const Icon = signature === 'dark' ? Moon : Sun
  return (
    <button
      type="button"
      onClick={() => setUiTheme(next)}
      aria-label={`Theme: Signature ${signature === 'dark' ? 'Dark' : 'Light'}. Switch to Signature ${signature === 'dark' ? 'Light' : 'Dark'}`}
      title={`Switch to Signature ${signature === 'dark' ? 'Light' : 'Dark'}`}
      className="hidden h-8 items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 text-[13px] font-semibold text-foreground transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none sm:inline-flex"
      data-testid="signature-mode-switch"
    >
      <Icon className="size-3.5 text-muted-foreground" aria-hidden />
      Signature {signature === 'dark' ? 'Dark' : 'Light'}
    </button>
  )
}

/** The theme choice, as a group for an account dropdown menu. */
export function ThemeMenuGroup() {
  const theme = useThemeChoice() ?? DEFAULT
  return (
    <DropdownMenuGroup>
      <DropdownMenuLabel className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
        <Palette className="size-3.5" aria-hidden />
        Theme
      </DropdownMenuLabel>
      <DropdownMenuRadioGroup value={theme} onValueChange={(v) => setUiTheme(v as ThemeChoice)}>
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
