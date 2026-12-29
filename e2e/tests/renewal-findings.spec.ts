import { expect, test, type Page } from '@playwright/test'

/**
 * Governance findings kept apart from renewal status (28 Dec 2026). Findings show early (Needs attention) but
 * never make a workspace Due; the renewal date and status are shown separately with one colour per status;
 * Home's figures equal the filters they open; reviewing findings keeps the renewal date and certifies nothing.
 */
const API = process.env.API_URL ?? 'http://localhost:8000'
const GOV = 'gov.admin@cloudaventa.onmicrosoft.com'
const ELEANOR = 'eleanor.vance@cloudaventa.onmicrosoft.com'
const THEMES = ['classic', 'modern', 'signature-light', 'signature-dark'] as const
const SHOTS = 'test-results/renewal-findings'
const STATUSES = ['Not due', 'Upcoming', 'Due', 'Overdue', 'Certified']

type Row = {
  workspaceId: string; workspaceTitle: string; renewalStatus: string; needsAttention: boolean; canReview: boolean
  certificationDue: string | null; state: string; findings: { status: string }[]
}

async function open(page: Page, upn: string, theme: string, view: string) {
  await page.addInitScript((t) => localStorage.setItem('polaris-ui-theme', t), theme)
  await page.route('**/api/v1/**', (route) =>
    route.continue({ headers: { ...route.request().headers(), 'x-polaris-user': upn } }),
  )
  await page.goto(`/?view=${view}`)
}

async function api<T>(page: Page, upn: string, path: string): Promise<T> {
  const res = await page.request.get(`${API}/api/v1${path}`, { headers: { 'x-polaris-user': upn } })
  expect(res.ok(), await res.text()).toBeTruthy()
  return res.json()
}

test.describe('Governance findings and renewal status', () => {
  test('statuses are exclusive and add up; findings never make a workspace Due', async ({ page }) => {
    // My Tasks lists a person's own workspaces only (28 Dec 2026): checked as a Business Owner.
    const rows = await api<Row[]>(page, ELEANOR, '/governance/access-reviews')
    const page1 = await api<{ counts: Record<string, number> }>(page, ELEANOR, '/governance/access-reviews/page?limit=1')
    const by = (s: string) => rows.filter((r) => r.renewalStatus === s).length
    expect(rows.every((r) => STATUSES.includes(r.renewalStatus))).toBeTruthy()
    expect(STATUSES.reduce((n, s) => n + by(s), 0)).toBe(rows.length)
    expect(page1.counts).toMatchObject({
      all: rows.length, attention: rows.filter((r) => r.needsAttention).length, upcoming: by('Upcoming'), due: by('Due'),
      overdue: by('Overdue'), certified: by('Certified'), 'not-due': by('Not due'), renewal: by('Due') + by('Overdue'),
    })
    // Early findings on workspaces that aren't due: visible, and not counted as renewal work.
    for (const r of rows.filter((x) => x.needsAttention && !['Due', 'Overdue'].includes(x.renewalStatus))) {
      expect(r.state).not.toBe('Due')
    }
  })

  for (const theme of THEMES) {
    test(`the list shows findings, renewal date and status separately (${theme})`, async ({ page }) => {
      await open(page, ELEANOR, theme, 'access-reviews')
      const list = page.getByTestId('access-reviews-page')
      await expect(list).toBeVisible({ timeout: 60_000 })
      // Opened without a filter: the renewal work ("Due or overdue").
      await expect(page.getByRole('tab', { name: /^Due or overdue/ })).toHaveAttribute('aria-selected', 'true')
      await page.getByRole('tab', { name: /^All/ }).click()
      await expect(page.getByRole('columnheader', { name: 'Governance findings' })).toBeVisible()
      await expect(page.getByRole('columnheader', { name: 'Renewal date' })).toBeVisible()
      await expect(page.getByRole('columnheader', { name: 'Renewal status' })).toBeVisible()
      await expect(page.getByTestId('access-review-row').first()).toBeVisible()
      await page.screenshot({ path: `${SHOTS}/${theme}-all.png`, fullPage: true })
      await page.getByRole('tab', { name: /^Needs attention/ }).click()
      await page.screenshot({ path: `${SHOTS}/${theme}-needs-attention.png`, fullPage: true })
    })
  }

  test("Home's figures equal the filters they open", async ({ page }) => {
    // The Home dashboard (administrators): its figures are personal, as the lists they open are.
    const c = await api<Record<string, number>>(page, GOV, '/me/counters')
    await open(page, GOV, 'modern', 'home')
    const findings = page.getByTestId('needs-attention-findings')
    await expect(findings).toContainText(String(c['m-findings']), { timeout: 60_000 })
    await findings.click()
    const tab = page.getByRole('tab', { name: /^Needs attention/ })
    await expect(tab).toHaveAttribute('aria-selected', 'true')
    await expect(tab).toContainText(String(c['m-findings']))
    await page.goto('/?view=home')
    await page.getByTestId('needs-attention-reviews').click()
    const renewal = page.getByRole('tab', { name: /^Due or overdue/ })
    await expect(renewal).toHaveAttribute('aria-selected', 'true')
    await expect(renewal).toContainText(String(c['m-renewals']))
  })

  test('renewal tasks are personal: a Service Administrator who owns nothing has none', async ({ page }) => {
    expect(await api<Row[]>(page, GOV, '/governance/access-reviews')).toEqual([])
    const c = await api<Record<string, number>>(page, GOV, '/me/counters')
    expect(c['m-renewals'] ?? 0).toBe(0)
    // Oversight stays in Administration: the Certifications list still shows the estate.
    const certs = await api<{ items: unknown[]; isAdmin: boolean }>(page, GOV, '/governance/certifications')
    expect(certs.isAdmin).toBe(true)
    expect(certs.items.length).toBeGreaterThan(0)
  })

  test('a Business Owner reviews findings without renewing or certifying', async ({ page }) => {
    const before = await api<Row[]>(page, ELEANOR, '/governance/access-reviews')
    const target = before.find((r) => r.needsAttention && r.canReview)
    test.skip(!target, 'No workspace of this owner has a new finding in this data set.')
    await open(page, ELEANOR, 'modern', 'access-reviews')
    await page.getByRole('tab', { name: /^Needs attention/ }).click()
    const row = page.getByTestId('access-review-row').filter({ hasText: target!.workspaceTitle }).first()
    await row.getByTestId('review-findings-action').click()
    await expect(page.getByTestId('findings-reviewed-note')).toContainText('Renewal date unchanged')
    const after = (await api<Row[]>(page, ELEANOR, '/governance/access-reviews')).find((r) => r.workspaceId === target!.workspaceId)!
    expect(after.needsAttention).toBe(false)
    expect(after.renewalStatus).toBe(target!.renewalStatus)
    expect(after.certificationDue).toBe(target!.certificationDue)
    const history = await api<{ workspaceId: string; completedAt: string }[]>(
      page, ELEANOR, `/governance/access-reviews/history?workspace_id=${target!.workspaceId}`)
    expect(history.filter((h) => Date.parse(h.completedAt) > Date.now() - 60_000)).toEqual([])
  })
})
