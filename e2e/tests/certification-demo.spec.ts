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

interface Row { id: string; name: string; due: string | null; held: boolean; businessOwners: string[]; originalDue: string | null; createdHere: boolean; realLockBlocked: string | null }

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
      await page.goto('/?view=settings&section=testing')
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

  for (const theme of ['modern', 'classic'] as const) {
    test(`${theme}: a real SharePoint lock for a workspace created here, confirmed, then released by restore`, async ({ page, request }) => {
      test.setTimeout(180_000)
      const view = (await (await request.get(base, { headers: headers(GOV) })).json()) as { items: Row[] }
      const ws = view.items.find((r) => !r.held && r.due && r.businessOwners.length && !r.realLockBlocked)
      test.skip(!ws, 'No workspace created in this environment to lock.')
      await as(page, GOV, theme)
      await page.goto('/?view=settings&section=testing')
      const section = page.getByTestId('certification-demo')
      await expect(section).toBeVisible({ timeout: 60_000 })
      await section.getByTestId('certification-demo-search').fill(ws!.name)
      const row = section.locator(`[data-testid="certification-demo-row"][data-id="${ws!.id}"]`)
      await expect(row.getByTestId('certification-demo-origin')).toHaveText('Created in this UAT')
      await row.getByRole('checkbox').check()
      await section.getByTestId('certification-demo-scenario').selectOption('overdue')
      await section.getByTestId('certification-demo-real-lock').check()
      await section.getByTestId('certification-demo-reason').fill(reason)
      await section.getByTestId('certification-demo-move').click()
      await expect(section.getByTestId('certification-demo-message')).toContainText('Real SharePoint lock (NoAccess) at the deadline: on')
      await expect(row).toContainText('Real lock at the deadline')

      await section.getByTestId('certification-demo-run').click()
      const dialog = page.getByTestId('certification-demo-confirm')
      await expect(dialog.getByTestId('certification-demo-plan-row')).toContainText('Locked in SharePoint (NoAccess)')
      const run = dialog.getByTestId('certification-demo-confirm-run')
      await expect(run).toBeDisabled()
      await expect(dialog.getByTestId('certification-demo-confirm-lock').locator('..')).toContainText('in SharePoint, NoAccess')
      await dialog.getByTestId('certification-demo-confirm-lock').check()
      await page.screenshot({ path: `test-results/certification-demo-${theme}-lock-confirm.png` })
      await run.click()
      await expect(section.getByTestId('certification-demo-message')).toContainText('1 locked')
      await expect(section.getByTestId('certification-demo-message')).toContainText('NoAccess')
      await expect(row.getByTestId('certification-demo-sharepoint')).toHaveText('NoAccess')
      await page.screenshot({ path: `test-results/certification-demo-${theme}-locked.png` })

      await section.getByTestId('certification-demo-restore').click()
      await expect(section.getByTestId('certification-demo-message')).toContainText('lock placed by the demonstration run was released')
      await expect(section.getByTestId('certification-demo-message')).toContainText('Unlock')
      await expect(row).toContainText(ws!.due!)
    })
  }

  test('someone who is not a Service Administrator can neither see nor use it', async ({ request }) => {
    const seen = await request.get(base, { headers: headers(JAMES) })
    expect(seen.status()).toBe(403) // configuration is read by Service Administrators only (S2, 28 Dec 2026)
    const post = await request.post(`${base}/adjust`, {
      headers: headers(JAMES), data: { workspaceIds: ['x'], scenario: 'overdue', reason },
    })
    expect(post.status()).toBe(403)
  })
})
