'use client'

/**
 * Charts for Administration › Reports: a donut, a bar list and a 12-month trend, drawn as plain SVG
 * (no chart library). Every segment and bar is a button that narrows the table (drill-down), works
 * from the keyboard and names its value; colour is never the only signal (labels and counts sit
 * beside every mark). Thin marks, a 2 px surface gap between donut segments, 2 px lines.
 */

import { useId, useMemo, useState } from 'react'

import { cn } from '@/lib/utils'

export interface Slice {
  key: string
  label: string
  value: number
  color: string
}

const fmt = (n: number) => n.toLocaleString('en-GB')
const pct = (n: number, total: number) => (total ? `${((n / total) * 100).toFixed(1)}%` : '—')

/** A donut with its legend; the centre shows the total, or the hovered segment. */
export function Donut({
  slices,
  total,
  totalLabel,
  selected,
  onPick,
  label,
}: {
  slices: Slice[]
  total: number
  totalLabel: string
  selected: string | null
  onPick: (key: string, label: string) => void
  label: string
}) {
  const [hover, setHover] = useState<string | null>(null)
  const r = 54
  const c = 2 * Math.PI * r
  const sum = slices.reduce((a, s) => a + s.value, 0)
  let acc = 0
  const arcs = slices.map((s) => {
    const len = sum ? (s.value / sum) * c : 0
    const arc = { ...s, dash: `${Math.max(len - 2, 0)} ${c}`, offset: -acc }
    acc += len
    return arc
  })
  const shown = slices.find((s) => s.key === (hover ?? selected))
  return (
    <div className="flex flex-wrap items-center gap-5">
      <svg viewBox="0 0 140 140" className="size-36 shrink-0" role="img" aria-label={label}>
        <g transform="rotate(-90 70 70)">
          <circle cx="70" cy="70" r={r} fill="none" stroke="var(--muted)" strokeWidth="22" />
          {arcs.map((a) =>
            a.value > 0 ? (
              <circle
                key={a.key}
                cx="70"
                cy="70"
                r={r}
                fill="none"
                stroke={a.color}
                strokeWidth={selected === a.key || hover === a.key ? 28 : 22}
                strokeDasharray={a.dash}
                strokeDashoffset={a.offset}
                opacity={selected && selected !== a.key ? 0.35 : 1}
                className="cursor-pointer transition-[stroke-width,opacity]"
                onMouseEnter={() => setHover(a.key)}
                onMouseLeave={() => setHover(null)}
                onClick={() => onPick(a.key, a.label)}
              >
                <title>{`${a.label}: ${fmt(a.value)} (${pct(a.value, sum)})`}</title>
              </circle>
            ) : null,
          )}
        </g>
        <text x="70" y="68" textAnchor="middle" className="fill-foreground text-[22px] font-semibold tabular-nums">
          {fmt(shown ? shown.value : total)}
        </text>
        <text x="70" y="86" textAnchor="middle" className="fill-muted-foreground text-[9px]">
          {shown ? `${shown.label.length > 18 ? `${shown.label.slice(0, 17)}…` : shown.label} · ${pct(shown.value, sum)}` : totalLabel}
        </text>
      </svg>
      <ul className="flex min-w-[12rem] flex-1 flex-col gap-0.5 text-sm">
        {slices.map((s) => (
          <li key={s.key}>
            <button
              type="button"
              aria-pressed={selected === s.key}
              onClick={() => onPick(s.key, s.label)}
              onMouseEnter={() => setHover(s.key)}
              onMouseLeave={() => setHover(null)}
              onFocus={() => setHover(s.key)}
              onBlur={() => setHover(null)}
              className={cn(
                'grid w-full grid-cols-[auto_1fr_auto_auto] items-center gap-2 rounded-md px-2 py-1 text-left hover:bg-muted',
                selected === s.key && 'bg-primary/10 ring-1 ring-primary/40',
              )}
            >
              <span aria-hidden className="size-2.5 rounded-[3px]" style={{ background: s.color }} />
              <span className="truncate">{s.label}</span>
              <span className="tabular-nums font-medium">{fmt(s.value)}</span>
              <span className="w-12 text-right text-xs tabular-nums text-muted-foreground">{pct(s.value, sum)}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

export interface Bar {
  key: string
  label: string
  value: number
  /** Status bars carry their own colour; others use the primary blue. */
  color?: string
  note?: string
}

/** Horizontal bars, one per row, each a drill-down button. */
export function BarList({
  bars,
  total,
  selected,
  onPick,
  showPct = true,
}: {
  bars: Bar[]
  /** For percentages; defaults to the sum of the bars. */
  total?: number
  selected: string | null
  onPick: (key: string, label: string) => void
  showPct?: boolean
}) {
  const max = Math.max(1, ...bars.map((b) => b.value))
  const sum = total ?? bars.reduce((a, b) => a + b.value, 0)
  return (
    <ul className="flex flex-col gap-1 text-sm">
      {bars.map((b) => (
        <li key={b.key}>
          <button
            type="button"
            aria-pressed={selected === b.key}
            onClick={() => onPick(b.key, b.label)}
            title={`${b.label}: ${fmt(b.value)}${showPct ? ` (${pct(b.value, sum)})` : ''}${b.note ? ` · ${b.note}` : ''}`}
            className={cn(
              'grid w-full grid-cols-[minmax(8rem,11rem)_1fr_auto] items-center gap-3 rounded-md px-2 py-1.5 text-left hover:bg-muted',
              selected === b.key && 'bg-primary/10 ring-1 ring-primary/40',
            )}
          >
            <span className="truncate">{b.label}</span>
            <span className="h-2.5 overflow-hidden rounded-full bg-muted">
              <span
                className="block h-full rounded-full"
                style={{ width: `${(b.value / max) * 100}%`, background: b.color ?? 'var(--primary)', minWidth: b.value ? 4 : 0 }}
              />
            </span>
            <span className="flex min-w-[5.5rem] items-baseline justify-end gap-2 tabular-nums">
              <span className="font-medium">{fmt(b.value)}</span>
              {showPct && <span className="w-11 text-right text-xs text-muted-foreground">{pct(b.value, sum)}</span>}
            </span>
          </button>
        </li>
      ))}
    </ul>
  )
}

export interface Series {
  key: string
  label: string
  color: string
  points: { day: string; value: number }[]
}

/** Lines over the last 12 months (one y-axis), with a crosshair and the values on hover. */
export function Trend({
  series,
  label,
  unit = '',
  empty,
}: {
  series: Series[]
  label: string
  unit?: string
  empty: string
}) {
  const id = useId()
  const [hover, setHover] = useState<number | null>(null)
  const days = useMemo(() => [...new Set(series.flatMap((s) => s.points.map((p) => p.day)))].sort(), [series])
  if (days.length === 0) {
    return <p className="rounded-md border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">{empty}</p>
  }
  const W = 560
  const H = 170
  const L = 40
  const R = 96
  const T = 10
  const B = 24
  const values = series.flatMap((s) => s.points.map((p) => p.value))
  // Counts: a whole-number axis with distinct ticks (0, half, top), top rounded up to an even number.
  const top = unit === '%' ? 100 : Math.max(2, Math.ceil(Math.max(...values) / 2) * 2)
  const bottom = unit === '%' ? Math.max(0, Math.floor((Math.min(...values) - 5) / 10) * 10) : 0
  const x = (i: number) => L + (days.length === 1 ? (W - L - R) / 2 : (i / (days.length - 1)) * (W - L - R))
  const y = (v: number) => T + (1 - (v - bottom) / (top - bottom || 1)) * (H - T - B)
  const ticks = [bottom, bottom + (top - bottom) / 2, top]
  const months = days
    .map((d, i) => ({ d, i }))
    .filter(({ d }, k, all) => k === 0 || d.slice(0, 7) !== all[k - 1].d.slice(0, 7))
  const byDay = series.map((s) => new Map(s.points.map((p) => [p.day, p.value])))
  const show = (v: number) => (unit === '%' ? `${v.toFixed(1)}%` : fmt(Math.round(v)))
  // Line-end labels: at each line's last value, pushed apart so equal or close values never overlap.
  const ends = series
    .map((s, k) => {
      const last = [...days].reverse().find((d) => byDay[k].has(d))
      return last ? { k, v: byDay[k].get(last)!, y: y(byDay[k].get(last)!) + 3 } : null
    })
    .filter((e): e is { k: number; v: number; y: number } => e !== null)
    .sort((p, q) => p.y - q.y)
  for (let i = 1; i < ends.length; i++) ends[i].y = Math.max(ends[i].y, ends[i - 1].y + 11)
  const overflow = ends.length ? ends[ends.length - 1].y - (H - B + 3) : 0
  if (overflow > 0) for (const e of ends) e.y -= overflow
  return (
    <div className="relative">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="h-auto w-full"
        role="img"
        aria-labelledby={`${id}-t`}
        onMouseLeave={() => setHover(null)}
        onMouseMove={(e) => {
          const box = (e.currentTarget as SVGSVGElement).getBoundingClientRect()
          const px = ((e.clientX - box.left) / box.width) * W
          const i = days.length === 1 ? 0 : Math.round(((px - L) / (W - L - R)) * (days.length - 1))
          setHover(Math.min(days.length - 1, Math.max(0, i)))
        }}
      >
        <title id={`${id}-t`}>{label}</title>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="var(--border)" strokeWidth="1" />
            <text x={L - 6} y={y(t) + 3} textAnchor="end" className="fill-muted-foreground text-[9px] tabular-nums">
              {show(t)}
            </text>
          </g>
        ))}
        {months.map(({ d, i }) => (
          <text key={d} x={x(i)} y={H - 6} textAnchor="middle" className="fill-muted-foreground text-[9px]">
            {new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { month: 'short' })}
          </text>
        ))}
        {series.map((s, k) => {
          const pts = days.map((d, i) => (byDay[k].has(d) ? `${x(i)},${y(byDay[k].get(d)!)}` : null)).filter(Boolean)
          const end = ends.find((e) => e.k === k)
          return (
            <g key={s.key}>
              {pts.length > 1 ? (
                <polyline points={pts.join(' ')} fill="none" stroke={s.color} strokeWidth="2" strokeLinejoin="round" />
              ) : (
                // One day only: later series are drawn on top, so earlier ones are larger and equal values stay visible.
                pts.map((p) => (
                  <circle key={p} cx={p!.split(',')[0]} cy={p!.split(',')[1]} r={4 + (series.length - 1 - k) * 3} fill={s.color} />
                ))
              )}
              {end && (
                <text x={W - R + 6} y={end.y} className="fill-foreground text-[9px]">
                  {`${s.label.length > 12 ? `${s.label.slice(0, 11)}…` : s.label} ${show(end.v)}`}
                </text>
              )}
            </g>
          )
        })}
        {hover !== null && (
          <line x1={x(hover)} x2={x(hover)} y1={T} y2={H - B} stroke="var(--muted-foreground)" strokeWidth="1" strokeDasharray="3 3" />
        )}
      </svg>
      {hover !== null && (
        <div
          className="pointer-events-none absolute top-1 rounded-md border border-border bg-popover px-2.5 py-1.5 text-xs shadow-md"
          style={{ left: `${Math.min(70, (x(hover) / W) * 100)}%` }}
        >
          <div className="font-medium">
            {new Date(`${days[hover]}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
          </div>
          {series.map((s, k) => (
            <div key={s.key} className="flex items-center gap-1.5">
              <span aria-hidden className="size-2 rounded-[2px]" style={{ background: s.color }} />
              <span>{s.label}</span>
              <span className="ml-auto pl-3 font-medium tabular-nums">
                {byDay[k].has(days[hover]) ? show(byDay[k].get(days[hover])!) : '—'}
              </span>
            </div>
          ))}
        </div>
      )}
      {days.length === 1 && (
        <p className="mt-1 text-xs text-muted-foreground">
          {`History starts on ${new Date(`${days[0]}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })}. Each day the report is refreshed adds a point.`}
        </p>
      )}
      {series.length > 1 && (
        <ul className="mt-1 flex flex-wrap gap-4 text-xs text-muted-foreground">
          {series.map((s) => (
            <li key={s.key} className="flex items-center gap-1.5">
              <span aria-hidden className="h-0.5 w-4 rounded" style={{ background: s.color }} />
              {s.label}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
