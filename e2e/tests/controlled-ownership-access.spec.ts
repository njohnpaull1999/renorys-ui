import { expect, test, type Page } from '@playwright/test'

/**
 * Business Ownership apart from Microsoft 365 access (UAT, 28 Dec 2026: IT-ProjectMercury-EXT showed
 * "View" and "Owner — Multiple sources (2)" to its Primary Business Owner after a guest was added):
 * - My Workspaces shows a Business Owner's registered ownership on its own line, and their effective
 *   Microsoft 365 access beside it, with Manage;
 * - the Members panel has a Refresh that reads Microsoft 365 again, keeping what is shown meanwhile;
 * - in every theme. Behaviour against the local in-memory API; read only (Refresh changes nothing).
 */
const API = process.env.API_URL ?? 'http://localhost:8000'
const ELEANOR = 'eleanor.vance@cloudaventa.onmicrosoft.com'
const THEMES = ['classic', 'modern', 'signature-light', 'signature-dark'] as const
const SHOTS = 'test-results/controlled-ownership-access'
const CEDAR = 'FA-ProjectCedar-CONF'

type Row = { name: string; businessOwner?: string | null; canManage: boolean; role: string | null; workspaceId: string | null }

async function as(page: Page, upn: string, theme: string) {
  await page.addInitScript((t) => localStorage.setItem('polaris-ui-theme', t), theme)
  await page.route('**/api/v1/**', (route) =>
    route.continue({ headers: { ...route.request().headers(), 'x-polaris-user': upn } }),
  )
}

test.describe('Controlled Ownership: Business Ownership apart from Microsoft 365 access', () => {
  test('every registered Business Owner row says so and can be managed (API)', async ({ page }) => {
    const res = await page.request.get(`${API}/api/v1/me/workspaces?view=all&limit=100`, {
      headers: { 'x-polaris-user': ELEANOR },
    })
    expect(res.ok(), await res.text()).toBeTruthy()
    const rows = ((await res.json()).items ?? []) as Row[]
    const owned = rows.filter((r) => r.businessOwner)
    expect(owned.length).toBeGreaterThan(0)
    for (const r of owned) {
      expect(r.businessOwner).toMatch(/^(Primary|Secondary) Business Owner$/)
      expect(r.canManage, `${r.name}: a registered Business Owner manages it`).toBe(true)
    }
    // Nobody else is labelled a Business Owner.
    for (const r of rows.filter((x) => !x.workspaceId)) expect(r.businessOwner ?? null).toBeNull()
  })

  for (const theme of THEMES) {
    test(`My Workspaces row and Members Refresh (${theme})`, async ({ page }) => {
      await as(page, ELEANOR, theme)
      await page.goto('/?view=my-workspaces')
      const owner = page.getByTestId('business-owner').first()
      await expect(owner).toBeVisible({ timeout: 60_000 })
      await expect(owner).toHaveText(/^(Primary|Secondary) Business Owner$/)
      // The nearest element holding both the ownership line and the row's action: the row.
      const row = owner.locator('xpath=ancestor::*[.//*[@data-testid="workspace-action"]][1]')
      await expect(row.getByTestId('access-via')).toContainText('Microsoft 365:')
      await expect(row.getByTestId('workspace-action')).toHaveText('Manage')
      await row.screenshot({ path: `${SHOTS}/${theme}-my-workspaces-row.png` })

      // Members: Refresh reads Microsoft 365 again and says when.
      await page.goto('/')
      await page
        .locator('[data-sidebar="menu-button"], [data-sidebar="menu-sub-button"]')
        .filter({ hasText: 'Manage Workspace' })
        .first()
        .click()
      // Modern themes: the workspace list and its Members section; Classic shows the selected workspace's
      // people inline (no section tabs).
      if (theme !== 'classic') {
        await page.getByRole('complementary', { name: 'Workspaces' }).getByRole('button', { name: new RegExp(CEDAR) }).click()
        await page.getByRole('navigation', { name: 'Workspace sections' }).getByRole('button', { name: 'Members' }).click()
      }
      const access = page.getByTestId('workspace-access')
      await expect(access).toBeVisible({ timeout: 60_000 })
      const refresh = access.getByTestId('access-refresh')
      await expect(refresh).toBeEnabled()
      const reads: string[] = []
      page.on('request', (r) => {
        if (r.method() === 'GET' && /\/workspaces\/[^/]+\/access$/.test(new URL(r.url()).pathname)) reads.push(r.url())
      })
      await refresh.click()
      await expect(access.getByTestId('access-refresh-bar')).toContainText(/Read from Microsoft 365 at \d\d:\d\d/)
      expect(reads.length).toBeGreaterThan(0)
      // The list stayed on screen (no skeleton) and the Business Owners section is still there.
      await expect(access.getByTestId('access-entry').first()).toBeVisible()
      await access.getByTestId('access-refresh-bar').screenshot({ path: `${SHOTS}/${theme}-refresh.png` })
    })
  }
})
