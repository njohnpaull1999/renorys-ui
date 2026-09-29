'use client'

import { AppShell } from '@/components/app-shell/app-shell'
import { HomeDashboard } from '@/components/dashboard/home-dashboard'
import { AppShell as ClassicAppShell } from '@/components/classic/app-shell/app-shell'
import { HomeDashboard as ClassicHomeDashboard } from '@/components/classic/dashboard/home-dashboard'
import { useUiTheme } from '@/components/ui-theme'

/** The whole app in the theme the user chose: Polaris Classic or Polaris Modern. */
export function ThemedApp() {
  const theme = useUiTheme()
  // One frame, while the browser's preference is read: no flash of the other theme.
  if (!theme) return <div className="min-h-svh bg-background" />
  if (theme === 'modern') {
    return (
      <AppShell>
        <HomeDashboard />
      </AppShell>
    )
  }
  return (
    <ClassicAppShell>
      <ClassicHomeDashboard />
    </ClassicAppShell>
  )
}
