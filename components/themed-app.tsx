'use client'

import { AppShell } from '@/components/app-shell/app-shell'
import { HomeDashboard } from '@/components/dashboard/home-dashboard'
import { AppShell as ClassicAppShell } from '@/components/classic/app-shell/app-shell'
import { HomeDashboard as ClassicHomeDashboard } from '@/components/classic/dashboard/home-dashboard'
import { useUiTheme } from '@/components/ui-theme'
import { deepLink } from '@/lib/deep-link'

/** The whole app in the theme the user chose: Polaris Classic or Polaris Modern. */
export function ThemedApp() {
  const theme = useUiTheme()
  // Deep link from RenOrisX Home or a notification: /?view=migrations opens that view. Read
  // only once the theme is known, i.e. in the browser.
  const requested = theme ? deepLink().view ?? undefined : undefined
  // The Workspaces "Overview" page was merged into Home; old links open Home.
  const initialView = requested === 'workspaces-overview' ? 'home' : requested
  // One frame, while the browser's preference is read: no flash of the other theme.
  if (!theme) return <div className="min-h-svh bg-background" />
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
