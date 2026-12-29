'use client'

/**
 * Settings → Information barriers: a read-only picture of the SAVED configuration.
 *
 * Rows are the configured segments (each an Entra group) plus "Other users"; columns are the divisions
 * mapped to a segment plus "Other divisions". A cell is Blocked when the row's segment has a barrier with
 * the segment the column's division belongs to — the same rule the service enforces
 * (`information_barrier_service.barred_segments`). Nothing here is configured or hard-coded: it is
 * derived entirely from the configuration the service returned, so it changes after each save.
 */

import type { InformationBarriers } from '@/lib/api/governance'

export type Cell = 'allowed' | 'blocked'

export interface BarrierMatrix {
  columns: { code: string; name: string }[]
  rows: { key: string; name: string; groupName: string; cells: Cell[]; other: Cell }[]
}

export function barrierMatrix(cfg: Pick<InformationBarriers, 'segments' | 'barriers' | 'divisions'>): BarrierMatrix {
  const segments = cfg.segments.filter((s) => s.groupId)
  const owner = new Map<string, string>() // division code → segment id
  segments.forEach((s, i) => s.divisions.forEach((d) => owner.set(d, s.id ?? String(i))))
  const columns = cfg.divisions.filter((d) => owner.has(d.code)).map((d) => ({ code: d.code, name: d.name }))
  const barred = (x: string, y: string | undefined) =>
    !!y && cfg.barriers.some((b) => (b.a === x && b.b === y) || (b.a === y && b.b === x))
  const rows: BarrierMatrix['rows'] = segments.map((s, i) => {
    const id = s.id ?? String(i)
    return {
      key: id,
      name: s.name,
      groupName: s.groupName,
      cells: columns.map((c) => (barred(id, owner.get(c.code)) ? 'blocked' : 'allowed')),
      other: 'allowed',
    }
  })
  rows.push({ key: '__other', name: 'Other users', groupName: '', cells: columns.map(() => 'allowed'), other: 'allowed' })
  return { columns, rows }
}

function Badge({ cell }: { cell: Cell }) {
  return cell === 'blocked' ? (
    <span
      data-cell="blocked"
      className="inline-flex rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-semibold text-red-700 dark:bg-red-950/50 dark:text-red-300"
    >
      Blocked
    </span>
  ) : (
    <span
      data-cell="allowed"
      className="inline-flex rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300"
    >
      Allowed
    </span>
  )
}

export function BarrierMatrixView({ config }: { config: Pick<InformationBarriers, 'segments' | 'barriers' | 'divisions'> }) {
  const { columns, rows } = barrierMatrix(config)
  if (rows.length === 1) return null // only "Other users": no segment saved yet
  return (
    <div className="flex flex-col gap-2" data-testid="barrier-matrix">
      <h3 className="text-sm font-semibold text-foreground">Effective Information Barrier Matrix</h3>
      <p className="text-xs text-muted-foreground">Read-only, from the saved configuration.</p>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[32rem] border-collapse text-sm">
          <caption className="sr-only">Information barrier matrix: user groups against workspace divisions</caption>
          <thead>
            <tr className="border-b border-border/70 text-left">
              <th scope="col" className="py-2 pr-4 font-semibold">User group</th>
              {columns.map((c) => (
                <th key={c.code} scope="col" className="py-2 pr-4 font-semibold" title={c.name}>
                  {c.code} workspace
                </th>
              ))}
              <th scope="col" className="py-2 pr-4 font-semibold">Other divisions</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key} className="border-b border-border/50 last:border-0" data-testid="barrier-matrix-row">
                <th scope="row" className="py-2 pr-4 text-left font-normal">
                  <span className="text-foreground">{r.name}</span>
                  {r.groupName && <span className="block text-xs text-muted-foreground">{r.groupName}</span>}
                </th>
                {r.cells.map((cell, i) => (
                  <td key={columns[i].code} className="py-2 pr-4">
                    <Badge cell={cell} />
                  </td>
                ))}
                <td className="py-2 pr-4">
                  <Badge cell={r.other} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">Allowed means subject to normal access and approval policies.</p>
    </div>
  )
}
