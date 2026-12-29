// API access probe (not part of the suite): the GET calls each administrative page makes for the
// Service Administrator, replayed as other accounts. Usage: node rbac_api_probe.mjs <out.json>
import { chromium, request } from '@playwright/test'
import fs from 'node:fs'

const WEB = 'http://localhost:3000'
const API = 'http://localhost:8000'
const SA = 'CloudAventa@CloudAventa.onmicrosoft.com'
const OTHERS = { aisha: 'aisha.rahman@CloudAventa.onmicrosoft.com', wsadmin: 'nithish.rajkrish@cloudaventa.onmicrosoft.com' }
const PAGES = ['administration', 'service-management', 'users-access', 'licence-management', 'customer-branding', 'email-templates',
  'terms-of-use', 'templates', 'policies', 'taxonomy', 'settings', 'audit', 'all-requests', 'workspace-registration',
  'ownership-reconciliation', 'workspace-oversight', 'governance-reports', 'access-governance', 'licensing', 'ai-platform-admin',
  'pp-overview', 'ai-overview']
const SHARED = new Set(['/me/entitlements', '/me', '/home', '/renspace/summary', '/branding', '/notifications', '/me/notifications'])
const [out] = process.argv.slice(2)
const browser = await chromium.launch()
const ctx = await browser.newContext()
await ctx.route('**/api/v1/**', (r) => r.continue({ headers: { ...r.request().headers(), 'x-polaris-user': SA } }))
const page = await ctx.newPage()
const calls = {}
let current = null
page.on('request', (r) => {
  if (!current || r.method() !== 'GET' || !r.url().includes('/api/v1/')) return
  const u = new URL(r.url())
  const p = u.pathname.replace(/^\/api\/v1/, '')
  if (SHARED.has(p) || p.startsWith('/me/') || p.startsWith('/notifications')) return
  ;(calls[current] ??= new Set()).add(p + u.search)
})
for (const id of PAGES) {
  await page.goto(`${WEB}/?view=${id}`)
  current = id
  await page.waitForTimeout(3500)
  current = null
}
await browser.close()
const api = await request.newContext()
const result = {}
for (const [id, set] of Object.entries(calls)) {
  result[id] = {}
  for (const path of set) {
    const row = {}
    for (const [who, upn] of Object.entries({ sa: SA, ...OTHERS })) {
      const r = await api.get(`${API}/api/v1${path}`, { headers: { 'x-polaris-user': upn } })
      row[who] = r.status()
    }
    result[id][path] = row
  }
}
fs.writeFileSync(out, JSON.stringify(result, null, 1))
for (const [id, rows] of Object.entries(result))
  for (const [p, r] of Object.entries(rows)) console.log(`${id.padEnd(26)} sa ${r.sa} aisha ${r.aisha} wsadmin ${r.wsadmin}  ${p.slice(0, 80)}`)
