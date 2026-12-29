'use client'

import { AppShell } from '@/components/app-shell/app-shell'
import { HomeDashboard } from '@/components/dashboard/home-dashboard'
import { AppShell as ClassicAppShell } from '@/components/classic/app-shell/app-shell'
import { HomeDashboard as ClassicHomeDashboard } from '@/components/classic/dashboard/home-dashboard'
import { useUiTheme } from '@/components/ui-theme'
import { deepLink } from '@/lib/deep-link'
import { restoredView } from '@/lib/auth/kept-place'
import { isAuthConfigured } from '@/lib/auth/msal-config'
import { identitySettled, onIdentitySettled } from '@/lib/auth/window-identity'
import { useEffect, useState } from 'react'

/** Whether this window's identity is known (always, without sign-in): pages start only then. */
function useIdentitySettled(): boolean {
  const [settled, setSettled] = useState(() => !isAuthConfigured || identitySettled())
  useEffect(() => {
    if (settled) return
    if (identitySettled()) setSettled(true)
    return onIdentitySettled(() => setSettled(true))
  }, [settled])
  return settled
}

/** The whole app in the theme the user chose: Polaris Classic or Polaris Modern. */
export function ThemedApp() {
  const theme = useUiTheme()
  const settled = useIdentitySettled()
  // Deep link from RenOrisX Home or a notification: /?view=migrations opens that view. Read
  // only once the theme is known, i.e. in the browser. Otherwise the page the person was on
  // before a full-page sign-in, if the same person came back (lib/auth/kept-place.ts).
  const requested = theme && settled ? deepLink().view ?? restoredView() ?? undefined : undefined
  // The Workspaces "Overview" page was merged into Home; old links open Home.
  const initialView = requested === 'workspaces-overview' ? 'home' : requested
  // One frame, while the browser's preference is read: no flash of the other theme.
  // Also while the window's identity is being settled, so no page reads anything as anyone else.
  if (!theme || !settled) return <div className="min-h-svh bg-background" />
  if (theme === 'modern') {
    return (
      <AppShell initialView={initialView}>
        <HomeDashboard />
      </AppShell>
    )
  }
  return (
    <ClassicAppShell initialView={initialView}>
      <ClassicHomeDashboard />
    </ClassicAppShell>
  )
}
