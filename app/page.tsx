import { AppShell } from '@/components/app-shell/app-shell'
import { HomeDashboard } from '@/components/dashboard/home-dashboard'

export default function Page() {
  return (
    <AppShell>
      <HomeDashboard />
    </AppShell>
  )
}
