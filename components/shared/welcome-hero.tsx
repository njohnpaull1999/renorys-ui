import { cn } from '@/lib/utils'

/* --------------------------------------------------------- cloud-flow background */

/** The supplied cloud-flow artwork (design/brand/renorys-homepage); versioned folder, cached for a year (next.config.mjs). */
const CLOUD_FLOW = '/brand/renorys/cloud-flow-v1/cloud-flow'
const cloudFlowSet = [960, 1440, 1920].map((w) => `${CLOUD_FLOW}-${w}.webp ${w}w`).join(', ')

/**
 * The cloud flow across the whole banner (cover, centred), with a white wash
 * on the left so the welcome text keeps its contrast. Absolutely positioned,
 * so the banner keeps its size. Put it first inside a `relative overflow-hidden`
 * banner; the text goes above it with `relative z-10`.
 */
export function CloudFlowBackground() {
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element -- static brand artwork, pre-sized variants */}
      <img
        src={`${CLOUD_FLOW}-1440.webp`}
        srcSet={cloudFlowSet}
        sizes="(min-width: 1024px) 80vw, 100vw"
        alt=""
        aria-hidden
        width={1920}
        height={641}
        fetchPriority="high"
        className="pointer-events-none absolute inset-0 size-full object-cover object-center"
        data-welcome-art
      />
      {/* Signature themes restyle these two through `data-welcome-*` (app/globals.css); Classic and Modern don't. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-gradient-to-r from-card/85 via-card/40 via-45% to-transparent to-75%"
        data-welcome-fade
      />
    </>
  )
}

/* ------------------------------------------------- governance shield + products */

const ICONS = '/brand/renorisx/v2'
/** Drawing space: the cluster is 440×160 and scales as one piece. */
const W = 440
const H = 160
const HUB = { x: 220, y: 62 }
const NODE = 40
const NODES = [
  { art: 'teams-365', x: 132, y: 32 },
  { art: 'sharepoint-365', x: 50, y: 74 },
  { art: 'onedrive', x: 126, y: 116 },
  { art: 'copilot', x: 308, y: 32 },
  { art: 'power-platform', x: 392, y: 72 },
  { art: 'documents', x: 310, y: 116 },
  { art: 'azure-storage', x: 392, y: 120 },
] as const

/** A gentle curve from the shield to a product, bowed away from the centre line, and its midpoint. */
function link(x: number, y: number) {
  const cx = (HUB.x + x) / 2
  const cy = (HUB.y + y) / 2 + (y < HUB.y ? -14 : 14)
  return {
    d: `M${HUB.x} ${HUB.y} Q${cx} ${cy} ${x} ${y}`,
    mid: { x: 0.25 * HUB.x + 0.5 * cx + 0.25 * x, y: 0.25 * HUB.y + 0.5 * cy + 0.25 * y },
  }
}

/**
 * The approved RENORYS shield, connected to the Microsoft 365 products it
 * governs (the existing product icons), on glowing platforms. One inline SVG
 * that scales with its box; static, no animation. Positioned by the caller.
 */
export function GovernanceCluster({ className }: { className?: string }) {
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      aria-hidden
      className={cn('pointer-events-none absolute top-1/2 right-0 -translate-y-1/2', className)}
    >
      <defs>
        <radialGradient id="wh-glow">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0.95" />
          <stop offset="0.45" stopColor="#bfe6ff" stopOpacity="0.55" />
          <stop offset="1" stopColor="#bfe6ff" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="wh-disc">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0.95" />
          <stop offset="0.6" stopColor="#d6efff" stopOpacity="0.8" />
          <stop offset="1" stopColor="#5ab4f5" stopOpacity="0.35" />
        </radialGradient>
        <linearGradient id="wh-line" x1="0" x2="1">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="1" stopColor="#7fd4ff" />
        </linearGradient>
      </defs>

      {/* Links, under everything else. */}
      {NODES.map((n) => {
        const { d, mid } = link(n.x, n.y)
        return (
          <g key={n.art}>
            <path d={d} fill="none" stroke="#7fd4ff" strokeWidth="5" strokeOpacity="0.25" />
            <path d={d} fill="none" stroke="url(#wh-line)" strokeWidth="1.8" />
            <circle cx={mid.x} cy={mid.y} r="2" fill="#ffffff" />
            <circle cx={mid.x} cy={mid.y} r="4.5" fill="#7fd4ff" fillOpacity="0.35" />
          </g>
        )
      })}

      {/* The shield on its platform, in a soft halo. */}
      <circle cx={HUB.x} cy={HUB.y} r="66" fill="url(#wh-glow)" />
      <ellipse cx={HUB.x} cy="112" rx="50" ry="12" fill="url(#wh-disc)" stroke="#3aa0f0" strokeOpacity="0.5" />
      <ellipse cx={HUB.x} cy="110" rx="34" ry="7" fill="none" stroke="#ffffff" strokeWidth="1.5" />
      <image href="/brand/renorys/mark-light.webp" x={HUB.x - 46} y={HUB.y - 50} width="92" height="92" />

      {/* Products on their platforms. */}
      {NODES.map((n) => (
        <g key={n.art}>
          <ellipse cx={n.x} cy={n.y + NODE / 2} rx="26" ry="7" fill="url(#wh-disc)" stroke="#3aa0f0" strokeOpacity="0.5" />
          <ellipse cx={n.x} cy={n.y + NODE / 2 - 1} rx="17" ry="4" fill="none" stroke="#ffffff" strokeWidth="1.2" />
          <image href={`${ICONS}/${n.art}-128.webp`} x={n.x - NODE / 2} y={n.y - NODE / 2} width={NODE} height={NODE} />
        </g>
      ))}
    </svg>
  )
}
