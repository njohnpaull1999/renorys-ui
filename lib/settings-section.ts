/**
 * Opening Settings at a section from another page (the Policies page's "Change … in Settings"). The
 * request is kept here, not in the address, because moving between pages clears the address
 * (lib/deep-link.ts). Settings takes it once when it opens; it changes nothing but which section shows.
 */

let requested: string | null = null

export function requestSettingsSection(section: string): void {
  requested = section
}

export function requestedSettingsSection(): string | null {
  return requested
}

/** Called once Settings has opened, so a later visit opens normally. */
export function clearRequestedSettingsSection(): void {
  requested = null
}
