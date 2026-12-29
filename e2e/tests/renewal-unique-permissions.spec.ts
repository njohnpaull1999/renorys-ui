import { expect, test, type Page } from '@playwright/test'

/**
 * Unique permissions in the workspace renewal (controlled ownership, 27 Dec 2026), both themes.
 *
 * Every unique permission the scan found is listed for the Business Owner, who marks it still appropriate
 * or needing remediation. Remediation shows the organisation's Service Desk instructions; nothing is
 * removed. Opening a renewal on a missing or old scan starts one in the background.
 *
 * Local run: API with TESTING_DEMO_ENVIRONMENT=true (demo scanner) and the web build on :3000.
 * The renewal is not completed here, so the run leaves the workspace as it was.
 */

const API = process.env.API_URL ?? 'http://localhost:8000'
const OWNER = 'eleanor.vance@cloudaventa.onmicrosoft.com'
const SHOTS = process.env.SHOTS_DIR ?? 'test-results/renewal-unique-permissions'

async function openAs(page: Page, upn: string, theme: 'modern' | 'classic', target: string) {
  await page.addInitScript(
    ([t, id]) => {
      localStorage.setItem('polaris-ui-theme', t as string)
      sessionStorage.setItem('renorys.lifecycle-target.workspace-renewal', id as string)
    },
    [theme, target],
  )
  await page.setExtraHTTPHeaders({ 'x-polaris-user': upn })
  await page.goto('/?view=workspace-renewal')
}

type Renewal = { canRenew: boolean; permissions: { items: { key: string }[]; refreshing: boolean } }

test.describe.serial('renewal: unique permissions recertified item by item', () => {
  let target = ''

  test.beforeAll(async ({ request }) => {
    const items = ((await (await request.get(`${API}/api/v1/governance/certifications`, { headers: { 'x-polaris-user': OWNER } })).json()) as {
      items: { workspaceId: string; canCertify: boolean }[]
    }).items
    // A workspace this owner renews whose scan lists unique permissions (the demo scanner gives Atlas four).
    const candidates = items.filter((r) => r.canCertify).map((r) => r.workspaceId)
    target = candidates.includes('ws-atlas') ? 'ws-atlas' : candidates[0]
    expect(target, 'a workspace the owner can renew').toBeTruthy()
    // Opening the renewal starts a scan in the background when none is fresh; wait for its results.
    await expect
      .poll(
        async () => {
          const r = (await (await request.get(`${API}/api/v1/workspaces/${target}/renewal`, { headers: { 'x-polaris-user': OWNER } })).json()) as Renewal
          return r.permissions.items.length
        },
        { timeout: 30_000, intervals: [1000] },
      )
      .toBeGreaterThan(0)
  })

  for (const theme of ['modern', 'classic'] as const) {
    test(`${theme}: each item needs a decision; remediation shows the Service Desk route; nothing is removed`, async ({ page, request }) => {
      await openAs(page, OWNER, theme, target)
      const section = page.getByTestId('renewal-permissions')
      await expect(section).toBeVisible()
      const rows = section.getByTestId('renewal-permission')
      const count = await rows.count()
      expect(count).toBeGreaterThan(0)
      await expect(section.getByTestId('renewal-permissions-scan')).toContainText('From the permission scan of')
      await expect(page.getByTestId('renewal-blockers')).toContainText('unique permission')
      await expect(section).toContainText('RENORYS never removes them')

      await rows.first().getByTestId('permission-remediation').click()
      await expect(section.getByTestId('renewal-permissions-service-desk')).toBeVisible()
      await expect(section.getByTestId('permissions-service-desk-instructions')).not.toBeEmpty()
      await rows.first().getByLabel(/Service Desk ticket/).fill('INC0042')
      await section.getByTestId('permissions-all-appropriate').click()
      await expect(page.getByTestId('renewal-blockers')).not.toContainText('unique permission')
      await expect(rows.nth(count > 1 ? 1 : 0).getByTestId(count > 1 ? 'permission-appropriate' : 'permission-remediation')).toHaveAttribute(
        'aria-checked',
        'true',
      )
      await page.screenshot({ path: `${SHOTS}/${theme}-renewal-unique-permissions.png`, fullPage: true })

      // Deciding changes nothing until the renewal is completed, and completing never removes a permission.
      const after = (await (await request.get(`${API}/api/v1/workspaces/${target}/renewal`, { headers: { 'x-polaris-user': OWNER } })).json()) as Renewal
      expect(after.permissions.items.length).toBe(count)
    })
  }
})
