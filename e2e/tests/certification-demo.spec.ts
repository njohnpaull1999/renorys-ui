import { expect, test, type Page } from '@playwright/test'

/**
 * Certification Demo Controls (Administration → Settings, UAT only): select a workspace, move its date
 * to overdue, run certification processing after the confirmation, restore the original date.
 * Needs an API designated for testing and demonstration (TESTING_DEMO_ENVIRONMENT=true); skipped otherwise.
 */
const API = process.env.API_URL ?? 'http://localhost:8000'
const GOV = 'gov.admin@cloudaventa.onmicrosoft.com'
const JAMES = 'james.whitfield@cloudaventa.onmicrosoft.com'
const headers = (upn: string) => ({ 'x-polaris-user': upn })
const reason = 'End-to-end check of the certification demo controls.'
const base = `${API}/api/v1/governance/certification-demo`

interface Row { id: string; name: string; due: string | null; held: boolean; businessOwners: string[]; originalDue: string | null }

async function as(page: Page, upn: string, theme: 'modern' | 'classic') {
  await page.addInitScript((t) => localStorage.setItem('polaris-ui-theme', t), theme)
  await page.route('**/api/v1/**', (route) => route.continue({ headers: { ...route.request().headers(), ...headers(upn) } }))
}

test.describe.serial('Certification Demo Controls', () => {
  test.beforeEach(async ({ request }) => {
    const r = await request.get(base, { headers: headers(GOV) })
    test.skip(!((await r.json()) as { canUse: boolean }).canUse, 'Not a testing or demonstration environment.')
  })
  test.afterAll(async ({ request }) => {
    const view = (await (await request.get(base, { headers: headers(GOV) })).json()) as { items?: Row[] }
    const held = (view.items ?? []).filter((r) => r.held).map((r) => r.id)
    if (held.length) await request.post(`${base}/restore`, { headers: headers(GOV), data: { workspaceIds: held, reason } })
  })

  for (const theme of ['modern', 'classic'] as const) {
    test(`${theme}: move to overdue, confirm and run, then restore the original date`, async ({ page, request }) => {
      test.setTimeout(180_000)
      const view = (await (await request.get(base, { headers: headers(GOV) })).json()) as { items: Row[] }
      const ws = view.items.find((r) => !r.held && r.due && r.businessOwners.length)!
      expect(ws, 'a governed workspace with a date and owners').toBeTruthy()

      await as(page, GOV, theme)
      await page.goto('/?view=settings')
      const section = page.getByTestId('certification-demo')
      await expect(section).toBeVisible({ timeout: 60_000 })
      await section.getByTestId('certification-demo-search').fill(ws.name)
      const row = section.locator(`[data-testid="certification-demo-row"][data-id="${ws.id}"]`)
      await expect(row).toBeVisible()
      await row.getByRole('checkbox').check()
      await section.getByTestId('certification-demo-scenario').selectOption('overdue')
      await section.getByTestId('certification-demo-reason').fill(reason)
      await section.getByTestId('certification-demo-move').click()
      await expect(section.getByTestId('certification-demo-message')).toContainText('Nothing is sent until you run')
      await expect(row.getByTestId('certification-demo-held')).toContainText(`original ${ws.due}`)
      await expect(row).toContainText('overdue')

      await section.getByTestId('certification-demo-run').click()
      const dialog = page.getByTestId('certification-demo-confirm')
      await expect(dialog).toBeVisible()
      await expect(dialog.getByTestId('certification-demo-plan-row')).toContainText('Overdue reminder to Business Owners')
      await page.screenshot({ path: `test-results/certification-demo-${theme}-confirm.png` })
      await dialog.getByTestId('certification-demo-confirm-run').click()
      await expect(section.getByTestId('certification-demo-message')).toContainText('Certification processing ran for 1 workspace')

      await section.getByTestId('certification-demo-restore').click()
      await expect(section.getByTestId('certification-demo-message')).toContainText('Restored 1 original date')
      await expect(row.getByTestId('certification-demo-held')).not.toContainText('original')
      await expect(row).toContainText(ws.due!)
      await page.screenshot({ path: `test-results/certification-demo-${theme}.png`, fullPage: true })
    })
  }

  test('someone who is not a Service Administrator can neither see nor use it', async ({ request }) => {
    const seen = await request.get(base, { headers: headers(JAMES) })
    expect(((await seen.json()) as { canUse: boolean }).canUse).toBe(false)
    const post = await request.post(`${base}/adjust`, {
      headers: headers(JAMES), data: { workspaceIds: ['x'], scenario: 'overdue', reason },
    })
    expect(post.status()).toBe(403)
  })
})
