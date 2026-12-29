'use client'

import { useCallback, useEffect, useState } from 'react'

import { isApiConfigured } from '@/lib/api/client'
import { getPolicySwitches, setPolicySwitch, type CataloguePolicy, type PolicySwitches } from '@/lib/api/governance'

/**
 * The policy catalogue as the governance service applies it (GET/PUT /governance/policies): every
 * rule, its enabled status, severity, applicability and remediation. A switch changes both the
 * request-time checks and the live workspace evaluation. Only a Service Administrator can change one.
 */
export function usePolicyCatalogue() {
  const [data, setData] = useState<PolicySwitches | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)

  useEffect(() => {
    if (!isApiConfigured) return
    const controller = new AbortController()
    getPolicySwitches(controller.signal)
      .then(setData)
      .catch((e) => !controller.signal.aborted && setError(e instanceof Error ? e.message : String(e)))
    return () => controller.abort()
  }, [])

  const toggle = useCallback(
    (p: CataloguePolicy) => {
      if (!p.switchable || !data?.canChange) return
      setBusy(p.code)
      setError(null)
      setPolicySwitch(p.code, !p.enabled)
        .then(setData)
        .catch((e) => setError(e instanceof Error ? e.message : String(e)))
        .finally(() => setBusy(null))
    },
    [data],
  )

  /** The switch's tooltip and whether it can be used. */
  const control = (p: CataloguePolicy) => {
    if (!p.switchable) return { disabled: true, title: 'Always applied: it can’t be switched off' }
    if (!data?.canChange) return { disabled: true, title: 'Only a Service Administrator can change policies' }
    return { disabled: busy === p.code, title: p.enabled ? 'On · applied at request and on live workspaces' : 'Off · switched off by a Service Administrator' }
  }

  return { catalogue: data?.catalogue ?? [], loaded: data !== null, canChange: !!data?.canChange, toggle, control, error }
}
