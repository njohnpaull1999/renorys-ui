import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'

import { ConnectivityPanel } from '@/components/diagnostics/connectivity-panel'

export const metadata = {
  title: 'Connectivity · RenOrisX',
  description:
    'Check whether this RenOrisX deployment can reach its governance service.',
}

export default function DiagnosticsPage() {
  return (
    <div className="min-h-svh bg-background">
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-10 md:px-6">
        <div className="flex flex-col gap-2">
          <Link
            href="/"
            className="inline-flex w-fit items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft className="size-3.5" />
            Back to RenOrisX
          </Link>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            Connectivity
          </h1>
          <p className="max-w-xl text-sm text-muted-foreground">
            Whether this deployment can reach the RenOrisX governance service, and
            what is wrong if it cannot.
          </p>
        </div>

        <ConnectivityPanel />
      </div>
    </div>
  )
}
