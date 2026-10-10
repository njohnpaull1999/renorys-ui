/**
 * Connectivity diagnostics.
 *
 * Answers "can this browser actually reach the governance service, and if not,
 * why" — a question that is otherwise painful because the browser deliberately
 * hides the difference between a blocked cross-origin response and an
 * unreachable host. Both surface to JavaScript as an opaque `TypeError`, so
 * every failure here carries a hint naming *both* possibilities rather than
 * guessing at one.
 *
 * Every check is read-only. Provisioning is not exercised: a diagnostics page
 * that creates workspaces as a side effect of being opened would be worse than
 * no diagnostics page.
 */

import {
  ACTING_USER,
  API_BASE_URL,
  ApiError,
  getHealth,
  getMetrics,
  getUsers,
  getWorkspaceTypes,
  isApiConfigured,
  listWorkspaces,
  policyCheck,
  previewName,
} from '@/lib/api/client'
import type { Health } from '@/lib/api/types'

export type CheckStatus = 'pending' | 'running' | 'pass' | 'fail' | 'warn'

export interface CheckResult {
  id: string
  label: string
  /** What this check proves when it passes. */
  proves: string
  status: CheckStatus
  durationMs: number | null
  detail: string | null
  /** What to do about it, when it fails. */
  hint: string | null
}

export interface DiagnosticsReport {
  checks: CheckResult[]
  health: Health | null
  startedAt: string
  apiBaseUrl: string
  actingUser: string
}

/** Turn a thrown error into an explanation someone can act on. */
function explain(error: unknown): { detail: string; hint: string } {
  if (error instanceof ApiError) {
    if (error.status === 0) {
      return {
        detail: error.message,
        hint:
          'Either the service is not running, or this origin is not permitted by its ' +
          'CORS configuration. The browser reports both identically. Check the service ' +
          'is up, then check CORS_ORIGIN_REGEX / CORS_ORIGINS on the API.',
      }
    }
    if (error.status === 401) {
      return {
        detail: error.message,
        hint:
          'The API is enforcing an API key. A browser cannot hold one secretly, so the ' +
          'key should be unset on any deployment a browser talks to.',
      }
    }
    if (error.status === 404) {
      return {
        detail: error.message,
        hint:
          'The service answered but the path was not found. NEXT_PUBLIC_POLARIS_API_URL ' +
          'may point at the wrong host, or include a path it should not.',
      }
    }
    if (error.status >= 500) {
      return {
        detail: error.message,
        hint: 'The service reached an error of its own. Check its logs.',
      }
    }
    return { detail: error.message, hint: 'Unexpected response from the service.' }
  }
  return {
    detail: error instanceof Error ? error.message : String(error),
    hint: 'Unexpected client-side error.',
  }
}

interface CheckSpec {
  id: string
  label: string
  proves: string
  run: (signal: AbortSignal) => Promise<string>
}

/** Read-only probes, ordered so the most fundamental failure reports first. */
function specs(health: { value: Health | null }): CheckSpec[] {
  return [
    {
      id: 'health',
      label: 'Service reachable',
      proves:
        'The browser completed a cross-origin request, so the host is up and this ' +
        'origin is permitted. A CORS failure fails here first.',
      run: async (signal) => {
        const result = await getHealth(signal)
        health.value = result
        return (
          `${result.status} · ${result.environment} · provisioner ` +
          `${result.provisioner} · storage ${result.storage} · v${result.version}`
        )
      },
    },
    {
      id: 'catalog',
      label: 'Workspace catalogue',
      proves:
        'The conversation can build its questions from the service rather than a ' +
        'hardcoded list.',
      run: async (signal) => {
        const types = await getWorkspaceTypes(signal)
        if (types.length === 0) throw new Error('The catalogue came back empty.')
        return `${types.length} workspace types: ${types.map((t) => t.type).join(', ')}`
      },
    },
    {
      id: 'directory',
      label: 'Directory lookup',
      proves: 'Owner pickers can be populated.',
      run: async (signal) => {
        const people = await getUsers(undefined, signal)
        return `${people.length} principals`
      },
    },
    {
      id: 'workspaces',
      label: 'Workspace list',
      proves: 'The dashboard table is showing live records, not sample data.',
      run: async (signal) => {
        const items = await listWorkspaces(signal)
        return `${items.length} workspaces`
      },
    },
    {
      id: 'metrics',
      label: 'Governance metrics',
      proves: 'The overview tiles are computed by the service.',
      run: async (signal) => {
        const metrics = await getMetrics(signal)
        return metrics.map((m) => `${m.label}: ${m.value}`).join(' · ')
      },
    },
    {
      id: 'preview',
      label: 'Name composition',
      proves:
        'The governed name is derived server-side by the same code that provisions ' +
        'the container.',
      run: async (signal) => {
        const preview = await previewName(
          {
            workspaceType: 'GADD Deal Site',
            name: 'Connectivity Check',
            divisionCode: 'GA',
            sensitivity: 'Confidential',
          },
          signal,
        )
        if (preview.displayName !== 'GA-ConnectivityCheck-CONF') {
          throw new Error(
            `Expected GA-ConnectivityCheck-CONF, got ${preview.displayName}.`,
          )
        }
        return preview.displayName
      },
    },
    {
      id: 'policy',
      label: 'Policy engine',
      proves: 'Requests are evaluated against policy before anything is provisioned.',
      run: async (signal) => {
        const verdict = await policyCheck(
          {
            workspaceType: 'GADD Deal Site',
            name: 'Connectivity Check',
            divisionCode: 'GA',
            sensitivity: 'Confidential',
          },
          signal,
        )
        return `${verdict.findings.length} rules evaluated · ${verdict.blockingCount} blocking`
      },
    },
  ]
}

/**
 * Run every check, reporting progress as it goes.
 *
 * Checks run in sequence rather than in parallel so a slow or failing service
 * produces a readable trace instead of seven simultaneous timeouts.
 */
export async function runDiagnostics(
  onProgress: (report: DiagnosticsReport) => void,
  signal?: AbortSignal,
): Promise<DiagnosticsReport> {
  const health: { value: Health | null } = { value: null }
  const controller = new AbortController()
  signal?.addEventListener('abort', () => controller.abort())

  const configCheck: CheckResult = {
    id: 'config',
    label: 'API configured',
    proves: 'NEXT_PUBLIC_POLARIS_API_URL is set, so the app is not in demo mode.',
    status: isApiConfigured ? 'pass' : 'fail',
    durationMs: 0,
    detail: isApiConfigured ? API_BASE_URL : 'Not set — the app is showing sample data.',
    hint: isApiConfigured
      ? null
      : 'Set NEXT_PUBLIC_POLARIS_API_URL in the hosting provider, then redeploy — ' +
        'Next.js inlines it at build time, so adding it without rebuilding changes nothing.',
  }

  const pending: CheckResult[] = specs(health).map((spec) => ({
    id: spec.id,
    label: spec.label,
    proves: spec.proves,
    status: 'pending',
    durationMs: null,
    detail: null,
    hint: null,
  }))

  const report: DiagnosticsReport = {
    checks: [configCheck, ...pending],
    health: null,
    startedAt: new Date().toISOString(),
    apiBaseUrl: API_BASE_URL,
    actingUser: ACTING_USER,
  }

  const publish = () => onProgress({ ...report, checks: [...report.checks] })
  publish()

  if (!isApiConfigured) {
    // Nothing else is meaningful without a base URL; leave the rest pending
    // rather than reporting seven failures with the same cause.
    return report
  }

  for (const spec of specs(health)) {
    const index = report.checks.findIndex((c) => c.id === spec.id)
    report.checks[index] = { ...report.checks[index], status: 'running' }
    publish()

    const started = performance.now()
    try {
      const detail = await spec.run(controller.signal)
      report.checks[index] = {
        ...report.checks[index],
        status: 'pass',
        durationMs: Math.round(performance.now() - started),
        detail,
        hint: null,
      }
    } catch (error) {
      const { detail, hint } = explain(error)
      report.checks[index] = {
        ...report.checks[index],
        status: 'fail',
        durationMs: Math.round(performance.now() - started),
        detail,
        hint,
      }
    }
    report.health = health.value
    publish()
  }

  return report
}

/** A plain-text summary, for pasting into an issue or a message. */
export function formatReport(report: DiagnosticsReport): string {
  const lines = [
    'RenOrisX connectivity report',
    `Generated: ${report.startedAt}`,
    `API: ${report.apiBaseUrl || '(not configured)'}`,
    `Acting user: ${report.actingUser}`,
    '',
  ]
  for (const check of report.checks) {
    const mark =
      check.status === 'pass'
        ? 'PASS'
        : check.status === 'fail'
          ? 'FAIL'
          : check.status.toUpperCase()
    const timing = check.durationMs === null ? '' : ` (${check.durationMs}ms)`
    lines.push(`[${mark}] ${check.label}${timing}`)
    if (check.detail) lines.push(`       ${check.detail}`)
    if (check.hint) lines.push(`       hint: ${check.hint}`)
  }
  return lines.join('\n')
}
