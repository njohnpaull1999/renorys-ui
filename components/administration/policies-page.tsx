'use client'

/**
 * Policies: the governance catalogue.
 *
 * The switches of POL-001 to POL-004 are real: they switch the matching rules
 * in the policy engine (`app/domain/policy.py`) on or off for every new request
 * (GET/PUT /governance/policies, `usePolicySwitches`). The other policies keep
 * their catalogue state and can't be switched here yet.
 */

import { useMemo, useState } from 'react'
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  Copy,
  FileCheck2,
  FileText,
  Info,
  Layers,
  LayoutGrid,
  ListFilter,
  MoreHorizontal,
  Search,
  ShieldAlert,
  TriangleAlert,
} from 'lucide-react'

import { cn } from '@/lib/utils'
import { ListPageHeader, SummaryCard } from '@/components/shared/list-page'
import { usePolicySwitches } from '@/components/shared/governance/use-policy-switches'
import { StatusIndicator } from '@/components/shared/status'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { LifecyclePolicySection } from '@/components/shared/lifecycle/lifecycle-policy-section'
import { isApiConfigured } from '@/lib/api/client'

type Severity = 'Blocking' | 'Warning'
type Scope = 'all' | 'all-but-external' | 'deal' | 'sensitivity' | 'external'

interface MockPolicy {
  id: string
  code: string
  title: string
  /** One line, for the table. */
  summary: string
  /** The full rule, shown when the row is expanded. */
  description: string
  severity: Severity
  scope: Scope
  appliesTo: string
  enabled: boolean
}

const initialPolicies: MockPolicy[] = [
  {
    id: 'pol-sconf-no-guest',
    code: 'POL-001',
    title: 'Strictly Confidential is internal-only',
    summary: 'Blocks provisioning when a Strictly Confidential workspace requests external sharing or guest access; guests found later by a permission scan are a policy violation.',
    description: 'A Strictly Confidential workspace may not share externally or give guests access, whatever its type. External Collaboration is the exception: it is labelled External Limited and shared with existing guests.',
    severity: 'Blocking',
    scope: 'all-but-external',
    appliesTo: 'All workspace types except External Collaboration',
    enabled: true,
  },
  {
    id: 'pol-deal-code-required',
    code: 'POL-002',
    title: 'Deal sites require a deal code',
    summary: 'Requires a deal code for Deal Site workspaces.',
    description: 'GADD and Five Arrows deal sites must carry a recognised deal code before they can be provisioned.',
    severity: 'Blocking',
    scope: 'deal',
    appliesTo: 'GADD Deal Site · Five Arrows Deal Site',
    enabled: true,
  },
  {
    id: 'pol-secondary-owner',
    code: 'POL-003',
    title: 'Confidential and above require a secondary owner',
    summary: 'Requires a secondary owner for Confidential and above workspaces.',
    description: 'A single point of ownership on a Confidential or Strictly Confidential workspace is treated as a segregation-of-duties gap.',
    severity: 'Warning',
    scope: 'sensitivity',
    appliesTo: 'Confidential · Strictly Confidential',
    enabled: true,
  },
  {
    id: 'pol-external-domain-allowlist',
    code: 'POL-004',
    title: 'Approved Domains must be named explicitly',
    summary: 'Requires approved domains to be named explicitly for external collaboration workspaces.',
    description: 'External Collaboration workspaces using Approved Domains sharing must list the counterparty domain rather than leaving it open-ended.',
    severity: 'Blocking',
    scope: 'external',
    appliesTo: 'External Collaboration',
    enabled: true,
  },
  {
    id: 'pol-certification-cadence',
    code: 'POL-005',
    title: 'Certification review cadence',
    summary: 'Enforces certification review cadence based on workspace type.',
    description: 'Every workspace must complete an access certification within the interval set for its sensitivity — 90 days for Strictly Confidential, 180 for Confidential, 365 for Internal.',
    severity: 'Warning',
    scope: 'all',
    appliesTo: 'All workspace types',
    enabled: true,
  },
  {
    id: 'pol-retention-floor',
    code: 'POL-006',
    title: 'Minimum retention by division',
    summary: 'Validates minimum retention period based on division or sensitivity.',
    description: 'Deal sites (GADD and Five Arrows) and all other workspaces keep 7 years; none may set retention below 5, regardless of what the template proposes.',
    severity: 'Blocking',
    scope: 'all',
    appliesTo: 'All workspace types',
    enabled: false,
  },
]

const scopeView: Record<Scope, { label: string; tint: string }> = {
  all: { label: 'All types', tint: 'bg-muted text-foreground/85' },
  'all-but-external': { label: 'All except External', tint: 'bg-muted text-foreground/85' },
  deal: { label: 'Deal sites', tint: 'bg-governance-muted text-governance' },
  sensitivity: { label: 'Confidential', tint: 'bg-success-muted text-success' },
  external: { label: 'External', tint: 'bg-brand-muted text-primary' },
}

export function PoliciesPage() {
  const { policies, toggle, control, error: switchError } = usePolicySwitches(initialPolicies)
  const [expanded, setExpanded] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [severities, setSeverities] = useState<Set<Severity>>(new Set())
  const [scopes, setScopes] = useState<Set<Scope>>(new Set())
  const [orderDesc, setOrderDesc] = useState(false)

  function flip<T>(set: Set<T>, value: T, update: (next: Set<T>) => void) {
    const next = new Set(set)
    if (!next.delete(value)) next.add(value)
    update(next)
  }

  const blockingCount = policies.filter((p) => p.severity === 'Blocking' && p.enabled).length
  const warningCount = policies.filter((p) => p.severity === 'Warning' && p.enabled).length

  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase()
    const filtered = policies
      .map((p, i) => ({ ...p, order: i + 1 }))
      .filter((p) => {
        if (severities.size > 0 && !severities.has(p.severity)) return false
        if (scopes.size > 0 && !scopes.has(p.scope)) return false
        if (!needle) return true
        return [p.code, p.title, p.appliesTo, p.summary].some((v) => v.toLowerCase().includes(needle))
      })
    return orderDesc ? filtered.reverse() : filtered
  }, [policies, query, severities, scopes, orderDesc])

  const onlySeverity = (s: Severity) => setSeverities((prev) => (prev.size === 1 && prev.has(s) ? new Set() : new Set([s])))
  const activeFilters = severities.size + scopes.size

  return (
    <div className="flex w-full min-w-0 flex-1 flex-col gap-4 p-4 md:px-6 md:py-5">
      <ListPageHeader
        icon={FileCheck2}
        title="Policies"
        description="The rules the policy engine checks on every workspace request. POL-001 to POL-004 switch the engine's rules on or off for new requests; the others are shown for reference."
      />
      {switchError && <p className="text-sm text-destructive">{switchError}</p>}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <SummaryCard
          icon={ShieldAlert}
          tone="danger"
          label="Blocking rules active"
          value={blockingCount}
          hint="Stop provisioning when they fail."
          active={severities.size === 1 && severities.has('Blocking')}
          onClick={() => onlySeverity('Blocking')}
        />
        <SummaryCard
          icon={TriangleAlert}
          tone="warning"
          label="Warning rules active"
          value={warningCount}
          hint="Surface, but do not block."
          active={severities.size === 1 && severities.has('Warning')}
          onClick={() => onlySeverity('Warning')}
        />
        <SummaryCard
          icon={FileText}
          tone="info"
          label="Rules defined"
          value={policies.length}
          hint="Across all workspace types."
          active={false}
          onClick={() => {
            setSeverities(new Set())
            setScopes(new Set())
            setQuery('')
          }}
        />
      </div>

      <section aria-labelledby="rules-heading" className="flex min-w-0 flex-col rounded-xl border border-border/70 bg-card shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-4 pb-3">
          <div className="flex items-center gap-3.5">
            <span
              className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-brand-muted text-primary" // design-ok: section icon tile, as in the design
              aria-hidden
            >
              <Layers className="size-5" />
            </span>
            <div className="flex flex-col">
              <h2 id="rules-heading" className="text-lg font-semibold text-foreground">
                Rules
              </h2>
              <p className="text-[13px] text-muted-foreground">
                In evaluation order. Blocking rules stop provisioning; warnings are recorded but do not block.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <InputGroup className="h-9 w-full rounded-lg bg-card sm:w-80">
              <InputGroupAddon>
                <Search className="text-muted-foreground" />
              </InputGroupAddon>
              <InputGroupInput
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search rules by name, ID or workspace type…"
                aria-label="Search rules"
              />
            </InputGroup>
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    variant="outline"
                    className={cn('h-9 bg-card shadow-xs', activeFilters > 0 && 'border-primary/45 text-primary')}
                  />
                }
              >
                <ListFilter data-icon="inline-start" className="text-primary" />
                Filter{activeFilters > 0 ? ` (${activeFilters})` : ''}
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuGroup>
                  <DropdownMenuLabel>Status</DropdownMenuLabel>
                  {(['Blocking', 'Warning'] as Severity[]).map((s) => (
                    <DropdownMenuCheckboxItem
                      key={s}
                      checked={severities.has(s)}
                      onCheckedChange={() => flip(severities, s, setSeverities)}
                    >
                      {s}
                    </DropdownMenuCheckboxItem>
                  ))}
                </DropdownMenuGroup>
                <DropdownMenuSeparator />
                <DropdownMenuGroup>
                  <DropdownMenuLabel>Applies to</DropdownMenuLabel>
                  {(Object.keys(scopeView) as Scope[]).map((s) => (
                    <DropdownMenuCheckboxItem key={s} checked={scopes.has(s)} onCheckedChange={() => flip(scopes, s, setScopes)}>
                      {scopeView[s].label}
                    </DropdownMenuCheckboxItem>
                  ))}
                </DropdownMenuGroup>
                {activeFilters > 0 && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      onClick={() => {
                        setSeverities(new Set())
                        setScopes(new Set())
                      }}
                    >
                      Clear filters
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        <div className="relative overflow-x-auto px-3">
          <table className="w-full text-sm lg:min-w-[56rem]" aria-label="Policy rules">
            <thead>
              <tr className="border-y border-border/70 bg-muted/40 text-left text-[13px] font-semibold text-foreground">
                <th className="w-[1%] px-3 py-2.5 whitespace-nowrap" aria-sort={orderDesc ? 'descending' : 'ascending'}>
                  <button
                    type="button"
                    onClick={() => setOrderDesc((d) => !d)}
                    className="inline-flex items-center gap-1 rounded-sm hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
                  >
                    Order
                    {orderDesc ? <ArrowDown className="size-3.5" aria-hidden /> : <ArrowUp className="size-3.5" aria-hidden />}
                  </button>
                </th>
                <th className="w-[1%] px-3 py-2.5 xl:whitespace-nowrap">Rule</th>
                <th className="hidden w-[1%] px-3 py-2.5 whitespace-nowrap md:table-cell">Applies to</th>
                <th className="hidden px-3 py-2.5 lg:table-cell">Description</th>
                <th className="w-[1%] px-3 py-2.5">Status</th>
                <th className="w-[1%] px-3 py-2.5">Enabled</th>
                <th className="w-12 px-3 py-2.5">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-3 py-10 text-center text-sm text-muted-foreground">
                    No rules match.
                  </td>
                </tr>
              )}
              {rows.map((p) => {
                const open = expanded === p.id
                const scope = scopeView[p.scope]
                return (
                  <tr
                    key={p.id}
                    data-testid="policy-row"
                    className={cn(
                      'border-b border-border/70 align-top transition-colors duration-150 hover:bg-muted/30',
                      !p.enabled && 'text-muted-foreground',
                    )}
                  >
                    <td className="px-3 py-3">
                      <span className="flex items-center gap-2.5">
                        <span className="w-4 text-right font-medium tabular-nums text-foreground">{p.order}</span>
                        <button
                          type="button"
                          onClick={() => setExpanded((e) => (e === p.id ? null : p.id))}
                          aria-expanded={open}
                          aria-label={`${open ? 'Hide' : 'Show'} the full rule for ${p.code}`}
                          className="rounded-sm text-foreground/70 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
                        >
                          <ChevronDown className={cn('size-4 transition-transform', open && 'rotate-180')} aria-hidden />
                        </button>
                      </span>
                    </td>
                    <td className="px-3 py-3 xl:whitespace-nowrap">
                      <div className="flex flex-col gap-0.5">
                        <span className="flex flex-wrap items-baseline gap-x-2.5 xl:flex-nowrap">
                          <span className="font-mono text-xs text-muted-foreground">{p.code}</span>
                          <span className="font-semibold text-foreground">{p.title}</span>
                        </span>
                        <span className="text-[13px] text-muted-foreground">{p.appliesTo}</span>
                        {open && (
                          <p className="mt-2 max-w-xl rounded-lg bg-muted/50 px-3 py-2 text-[13px] whitespace-normal text-foreground/85">
                            {p.description}
                          </p>
                        )}
                      </div>
                    </td>
                    <td className="hidden px-3 py-3 md:table-cell">
                      <span
                        className={cn(
                          'inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 text-xs font-semibold whitespace-nowrap',
                          scope.tint,
                        )}
                      >
                        <LayoutGrid className="size-3.5" aria-hidden />
                        {scope.label}
                      </span>
                    </td>
                    <td className="hidden px-3 py-3 text-[13px] text-foreground/85 lg:table-cell">{p.summary}</td>
                    <td className="px-3 py-3">
                      <StatusIndicator tone={p.severity === 'Blocking' ? 'danger' : 'warning'} pill>
                        {p.severity}
                      </StatusIndicator>
                    </td>
                    <td className="px-3 py-3">
                      <Switch
                        checked={p.enabled}
                        onCheckedChange={() => toggle(p.id)}
                        disabled={control(p).disabled}
                        aria-label={`${p.enabled ? 'Disable' : 'Enable'} ${p.title}`}
                        title={control(p).title}
                        data-testid={`policy-switch-${p.code}`}
                      />
                    </td>
                    <td className="px-3 py-3">
                      <DropdownMenu>
                        <DropdownMenuTrigger
                          render={
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              aria-label={`Actions for ${p.code}`}
                              className="text-muted-foreground"
                            />
                          }
                        >
                          <MoreHorizontal className="size-4" />
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-52">
                          <DropdownMenuItem onClick={() => setExpanded((e) => (e === p.id ? null : p.id))}>
                            <ChevronDown />
                            {open ? 'Hide the full rule' : 'Show the full rule'}
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => void navigator.clipboard?.writeText(p.code)}>
                            <Copy />
                            Copy rule ID
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>

        <div className="m-4 flex items-start gap-2.5 rounded-lg border border-primary/15 bg-brand-muted/50 px-4 py-2.5 text-[13px] text-foreground/80">
          <Info className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
          <p>
            This is a static preview. The rules actually enforced live in the governance service and are evaluated
            on every workspace request — the switches here have no effect on them.
          </p>
        </div>
      </section>

      {/* Renewal periods, notices and deadline actions: changed by Workspaces Administrators (also in Settings). */}
      {isApiConfigured && <LifecyclePolicySection />}
    </div>
  )
}
