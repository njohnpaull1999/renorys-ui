'use client'

/**
 * Audit → Administration: service activation, Service Administrator and
 * access changes, licensing and licence notifications, and refused privileged
 * operations. Commercial message contents and REN-IT's addresses are never in
 * these events (the API leaves them out).
 */

import { useEffect, useState } from 'react'

import { getAdminAudit, type AdminAuditEvent } from '@/lib/api/administration'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { ToneBadge } from '@/components/shared/status'
import { ExportButton, ListSearch } from '@/components/shared/list-page'
import { ActionError, EmptyNote, LoadingRows, RefreshButton, WithTip, errorText, formatWhen, shortUpn } from '@/components/shared/governance/kit-page'
import { Select } from '@/components/shared/governance/identity-parts'

const CATEGORIES = [
  { id: '', label: 'All administration' },
  { id: 'administration', label: 'Administration' },
  { id: 'identity', label: 'Roles and access' },
  { id: 'licensing', label: 'Licensing' },
  { id: 'commercial', label: 'Licence notifications' },
]

const OUTCOME_TONE = { succeeded: 'success', refused: 'danger', failed: 'warning' } as const

export function AdministrationAudit() {
  const [category, setCategory] = useState('')
  const [q, setQ] = useState('')
  const [tick, setTick] = useState(0)
  const [items, setItems] = useState<AdminAuditEvent[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    const t = setTimeout(() => {
      getAdminAudit({ category, q, limit: 500 }, controller.signal)
        .then((r) => {
          setItems(r.items)
          setError(null)
        })
        .catch((e) => !controller.signal.aborted && setError(errorText(e, "Couldn't load administrative events.")))
        .finally(() => !controller.signal.aborted && setLoading(false))
    }, 250)
    return () => {
      clearTimeout(t)
      controller.abort()
    }
  }, [category, q, tick])

  return (
    <div className="flex flex-col gap-3" data-testid="administration-audit">
      <div className="flex flex-wrap items-center gap-2">
        <ListSearch value={q} onChange={setQ} label="Search administrative events" placeholder="Search actor, action, target…" />
        <Select value={category} onChange={setCategory} label="Category" className="h-9">
          {CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
        </Select>
        <RefreshButton onClick={() => setTick((n) => n + 1)} loading={loading} />
        <ExportButton
          filename="administration-audit.csv"
          header={['When (UTC)', 'Actor', 'Action', 'Target', 'Detail', 'Category', 'Outcome']}
          rows={(items ?? []).map((e) => [e.at, e.actor, e.action, e.target, e.detail, e.category, e.outcome])}
        />
      </div>
      <ActionError message={error} />
      {loading && !items && <LoadingRows rows={5} />}
      {items && items.length === 0 && <EmptyNote>No administrative events match.</EmptyNote>}
      {items && items.length > 0 && (
        <div className="overflow-x-auto rounded-lg border border-border/70 bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>When</TableHead>
                <TableHead>Actor</TableHead>
                <TableHead>Action</TableHead>
                <TableHead className="hidden md:table-cell">Detail</TableHead>
                <TableHead>Outcome</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((e) => (
                <TableRow key={e.id} className="align-top" data-testid="admin-audit-row">
                  <TableCell className="tabular-nums whitespace-nowrap">{formatWhen(e.at)}</TableCell>
                  <TableCell><WithTip tip={e.actor}>{shortUpn(e.actor)}</WithTip></TableCell>
                  <TableCell className="max-w-md whitespace-normal">
                    <span className="text-muted-foreground">{e.action}</span>{' '}
                    <span className="font-medium text-foreground">{e.target}</span>
                    <span className="block text-xs text-muted-foreground">{e.category}</span>
                  </TableCell>
                  <TableCell className="hidden max-w-lg whitespace-pre-line text-muted-foreground md:table-cell">{e.detail || '—'}</TableCell>
                  <TableCell><ToneBadge tone={OUTCOME_TONE[e.outcome]}>{e.outcome[0].toUpperCase() + e.outcome.slice(1)}</ToneBadge></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  )
}
