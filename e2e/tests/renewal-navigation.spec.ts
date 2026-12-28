import { expect, test, type Page } from '@playwright/test'

/**
 * Renewal navigation and usability (UAT, 28 Dec 2026):
 * - the renewal page has a breadcrumb and Back to the page it came from, which comes back on the same tab and search;
 * - leaving with unsaved decisions asks first;
 * - Keep / Remove states read clearly in every theme;
 * - every disabled renewal action says why (View only);
 * - Home's Needs attention panel has no View all, only its own drill-downs.
 */
const API = process.env.API_URL ?? 'http://localhost:8000'
const GOV = 'gov.admin@cloudaventa.onmicrosoft.com'
const ELEANOR = 'eleanor.vance@cloudaventa.onmicrosoft.com'
const THEMES = ['classic', 'modern', 'signature-light', 'signature-dark'] as const
const SHOTS = 'test-results/renewal-navigation'

type Row = { workspaceId: string; workspaceTitle: string; canReview: boolean }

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

test.describe('Renewal navigation', () => {
  for (const theme of THEMES) {
    test(`breadcrumb, Back with tab and search kept, unsaved warning, Keep states (${theme})`, async ({ page }) => {
      const rows = await api<Row[]>(page, ELEANOR, '/governance/access-reviews')
      const target = rows.find((r) => r.canReview)
      test.skip(!target, 'This owner has no workspace to renew in this data set.')
      await open(page, ELEANOR, theme, 'access-reviews')
      await expect(page.getByTestId('access-reviews-page')).toBeVisible({ timeout: 60_000 })
      await page.getByRole('tab', { name: /^All/ }).click()
      await page.getByLabel('Search access reviews').fill(target!.workspaceTitle)
      const row = page.getByTestId('access-review-row').filter({ hasText: target!.workspaceTitle }).first()
      await row.getByTestId('review-renew').click()

      // Breadcrumb and Back to where it was opened from.
      await expect(page.getByTestId('workspace-renewal-page')).toBeVisible({ timeout: 60_000 })
      await expect(page.getByTestId('detail-back')).toHaveText(/Back to Access Reviews/)
      const crumb = page.getByTestId('detail-breadcrumb')
      await expect(crumb).toContainText('My Tasks')
      await expect(crumb).toContainText(/Renew \S+/)
      await expect(page.getByTestId('renewal-people')).toBeVisible({ timeout: 60_000 })

      // Keep / Remove: the selected option is a solid fill with a tick; screenshot for the theme comparison.
      const keep = page.getByRole('radio', { name: 'Keep' }).first()
      if (await keep.count()) {
        await expect(keep).toHaveAttribute('data-selected', 'true')
        await page.getByTestId('renewal-people').screenshot({ path: `${SHOTS}/${theme}-people.png` })
      }

      // An unsaved decision: leaving asks; Stay keeps the page; Discard goes back.
      await page.getByTestId('classification-confirm').check()
      await page.getByTestId('detail-back').click()
      await expect(page.getByTestId('unsaved-changes-dialog')).toBeVisible()
      await page.screenshot({ path: `${SHOTS}/${theme}-unsaved.png` })
      await page.getByTestId('unsaved-stay').click()
      await expect(page.getByTestId('workspace-renewal-page')).toBeVisible()
      await page.getByTestId('detail-back').click()
      await page.getByTestId('unsaved-discard').click()

      // Back on the same tab with the same search.
      await expect(page.getByTestId('access-reviews-page')).toBeVisible({ timeout: 60_000 })
      await expect(page.getByRole('tab', { name: /^All/ })).toHaveAttribute('aria-selected', 'true')
      await expect(page.getByLabel('Search access reviews')).toHaveValue(target!.workspaceTitle)
    })
  }

  test('a Service Administrator who is not an owner sees View only, with the reason', async ({ page }) => {
    const certs = await api<{ items: { workspaceId: string; name?: string }[] }>(page, GOV, '/governance/certifications')
    const ws = certs.items[0]
    test.skip(!ws, 'No workspace in this data set.')
    const view = await api<{ canRenew: boolean }>(page, GOV, `/workspaces/${ws.workspaceId}/renewal`)
    expect(view.canRenew).toBe(false)
    await page.addInitScript((id) => sessionStorage.setItem('renorys.lifecycle-target.workspace-renewal', id), ws.workspaceId)
    await open(page, GOV, 'signature-dark', 'workspace-renewal')
    await expect(page.getByTestId('renewal-view-only')).toBeVisible({ timeout: 60_000 })
    await expect(page.getByTestId('renewal-view-only')).toContainText(/Primary or Secondary Business Owner/)
    // Default Back for a page opened without an origin.
    await expect(page.getByTestId('detail-back')).toHaveText(/Back to Access Reviews/)
    await page.screenshot({ path: `${SHOTS}/signature-dark-view-only.png`, fullPage: true })
  })

  test("Home's Needs attention has no View all; its drill-downs stay", async ({ page }) => {
    await open(page, GOV, 'modern', 'home')
    const panel = page.getByTestId('home-needs-attention')
    await expect(panel).toBeVisible({ timeout: 60_000 })
    await expect(panel.getByRole('button', { name: /View all/ })).toHaveCount(0)
    await expect(panel.locator('[data-testid^="needs-attention-"]').first()).toBeVisible()
  })
})
