import { expect, test, type Page } from '@playwright/test'

/**
 * My Workspaces from the central inventory, through the real UI: four tabs
 * (All Workspaces, Owned by Me, Shared with Me, Favourites) whose counters are
 * the rows they hold, the filters that replaced the other tabs, and the site
 * detail in Manage Workspaces a row opens.
 * Read-only apart from a favourite that is set and cleared again.
 *
 * Signs in as Amara through the local header identity: she owns a Team and a
 * site that RENORYS doesn't manage, and reaches others through nested groups.
 */

const AMARA = 'amara.okafor@cloudaventa.onmicrosoft.com'

async function asAmara(page: Page) {
  await page.route('**/api/v1/**', (route) =>
    route.continue({ headers: { ...route.request().headers(), 'x-polaris-user': AMARA } }),
  )
}

const panel = (page: Page) => page.getByTestId('my-workspaces-panel')
const tab = (page: Page, label: string) => panel(page).getByRole('tab', { name: new RegExp(`^${label}`) })
const row = (page: Page, name: string) =>
  panel(page).getByTestId('my-workspace-row').filter({ hasText: name })

/** My Workspaces on one tab, then a row's name opens it in Manage Workspaces. */
async function openFromTab(page: Page, label: string, name: string) {
  await page.goto('/?view=my-workspaces')
  await tab(page, label).click()
  await panel(page).getByRole('searchbox').or(panel(page).getByRole('textbox')).first().fill(name)
  await row(page, name).getByRole('button', { name: new RegExp(name) }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Manage workspaces' })).toBeVisible()
}

const ELEANOR = 'eleanor.vance@cloudaventa.onmicrosoft.com'
const API_URL = process.env.API_URL ?? 'http://localhost:8000'

async function sitesOwned(page: Page, upn: string): Promise<number> {
  const r = await page.request.get(`${API_URL}/api/v1/me/workspaces/counts`, { headers: { 'x-polaris-user': upn } })
  return ((await r.json()) as { counts: Record<string, number> }).counts.owned
}

test.describe('my workspaces', () => {
  test.skip(!!process.env.PRODUCTION, 'local demo identities only')

  for (const theme of ['modern', 'classic'] as const) {
    test(`${theme}: a site just created is in Owned by Me at once, and Refresh keeps it`, async ({ page }) => {
      await page.addInitScript((t) => localStorage.setItem('polaris-ui-theme', t), theme)
      const before = await sitesOwned(page, ELEANOR)
      const name = `Inventory Check ${theme} ${Date.now()}`
      const created = await page.request.post(`${API_URL}/api/v1/workspaces`, {
        headers: { 'x-polaris-user': ELEANOR },
        data: {
          workspaceType: 'SharePoint Site', name, divisionCode: 'IT', sensitivity: 'Internal',
          primaryOwner: ELEANOR, secondaryOwner: AMARA, personalData: 'No', aiReady: false, fileArchiving: false,
        },
      })
      expect(created.status(), await created.text()).toBe(202)
      const { id } = (await created.json()) as { id: string }
      // Every type waits for both Business Owners, in order.
      for (const owner of [ELEANOR, AMARA]) {
        const approved = await page.request.post(`${API_URL}/api/v1/requests/${id}/approve`, { headers: { 'x-polaris-user': owner }, data: {} })
        expect(approved.ok(), await approved.text()).toBeTruthy()
      }
      await expect
        .poll(async () => {
          const r = await page.request.get(`${API_URL}/api/v1/requests/${id}`, { headers: { 'x-polaris-user': ELEANOR } })
          return ((await r.json()) as { status: string }).status
        }, { timeout: 30_000 })
        .toBe('Completed')

      await page.route('**/api/v1/**', (route) =>
        route.continue({ headers: { ...route.request().headers(), 'x-polaris-user': ELEANOR } }),
      )
      await page.goto('/?view=my-workspaces')
      // No waiting for the daily discovery: the counter already includes it.
      await expect(tab(page, 'Owned by Me')).toContainText(String(before + 1))
      await page.getByTestId('workspaces-refresh').click()
      await expect(page.getByTestId('workspaces-refreshed')).toContainText('Refreshed')
      await expect(tab(page, 'Owned by Me')).toContainText(String(before + 1))

      await tab(page, 'Owned by Me').click()
      const display = `IT-${name.replace(/\s+/g, '')}-INT`
      await panel(page).getByRole('searchbox').or(panel(page).getByRole('textbox')).first().fill(display)
      await expect(row(page, display)).toBeVisible()
      await expect(row(page, display).locator('[data-governance]')).toHaveText('Managed')
      // The co-owner sees it too.
      expect(await sitesOwned(page, AMARA)).toBeGreaterThan(0)
    })
  }

  for (const theme of ['modern', 'classic'] as const) {
    test(`${theme}: exactly four tabs, All Workspaces first, every counter is its rows`, async ({ page }) => {
      await page.addInitScript((t) => localStorage.setItem('polaris-ui-theme', t), theme)
      await asAmara(page)
      const r = await page.request.get(`${API_URL}/api/v1/me/workspaces/counts`, { headers: { 'x-polaris-user': AMARA } })
      const counts = ((await r.json()) as { counts: Record<string, number> }).counts
      await page.goto('/?view=my-workspaces')
      const tabs = panel(page).getByRole('tab')
      await expect(tabs).toHaveText([
        `All Workspaces${counts.all}`, `Owned by Me${counts.owned}`,
        `Shared with Me${counts.shared}`, `Favourites${counts.favourites}`,
      ])
      // One workspace is in Owned by Me or Shared with Me, never both.
      expect(counts.owned + counts.shared).toBe(counts.all)
      for (const gone of ['Sites I Own', 'Teams I Own', 'Sites I Have Access To', 'Teams I Belong To', 'Manage My Other Sites']) {
        await expect(page.getByRole('tab', { name: new RegExp(`^${gone}`) })).toHaveCount(0)
      }
      await expect(tab(page, 'All Workspaces')).toHaveAttribute('aria-selected', 'true')
      // No second row of All / Owned by me / Needs attention.
      await expect(page.getByRole('tab', { name: /^Needs attention/ })).toHaveCount(0)
      await expect(page.getByTestId('my-workspaces-total')).toHaveText(`${counts.all} workspaces`)
      // Each tab says exactly how many rows it holds.
      for (const [label, key] of [['Shared with Me', 'shared'], ['Owned by Me', 'owned']] as const) {
        await tab(page, label).click()
        await expect(page.getByTestId('my-workspaces-total')).toHaveText(`${counts[key]} workspaces`)
      }
      // How the person reaches each workspace is on the row.
      await tab(page, 'Shared with Me').click()
      await expect(panel(page).getByRole('columnheader', { name: 'Access via' })).toBeVisible()
      await expect(panel(page).getByTestId('access-via').first()).not.toBeEmpty()

      // Governance and Needs attention are filters on the same rows.
      await tab(page, 'All Workspaces').click()
      await page.getByTestId('my-workspaces-filter').click()
      await page.getByTestId('filter-governance-not-managed').click()
      await page.keyboard.press('Escape')
      await expect(page.getByTestId('my-workspaces-total')).toContainText('match')
      const rows = panel(page).getByTestId('my-workspace-row')
      await expect(rows.first().locator('[data-governance]')).toHaveText('Registered only')
      await expect(rows.locator('[data-governance]').filter({ hasNotText: 'Registered only' })).toHaveCount(0)
      await page.getByTestId('my-workspaces-filter').click()
      await expect(page.getByTestId('filter-needs-attention')).toBeVisible()
      // Workspace type and role took the place of the Sites / Teams tabs.
      await expect(page.getByTestId('filter-type-teams')).toBeVisible()
      await expect(page.getByTestId('filter-role-owner')).toBeVisible()
    })
  }

  test('other sites are labelled and open read-only details with verification', async ({ page }) => {
    await asAmara(page)
    await page.goto('/?view=my-workspaces')
    // What was the "Manage My Other Sites" tab: Owned by Me, filtered to Registered only.
    await tab(page, 'Owned by Me').click()
    await page.getByTestId('my-workspaces-filter').click()
    await page.getByTestId('filter-governance-not-managed').click()
    await page.keyboard.press('Escape')
    await expect(row(page, 'SiteFromAdminPanel').locator('[data-governance]')).toHaveText('Registered only')
    await openFromTab(page, 'Owned by Me', 'SiteFromAdminPanel')
    const detail = page.getByTestId('inventory-site-detail')
    await expect(detail.getByText('Registered only').first()).toBeVisible()
    await detail.getByRole('button', { name: 'Verify now' }).click()
    await expect(detail.getByText('Verified', { exact: true })).toBeVisible()
    await expect(detail.getByRole('button', { name: 'Request enrolment' })).toBeVisible()
  })

  test('switching views and favouriting a site', async ({ page }) => {
    await asAmara(page)
    await openFromTab(page, 'Shared with Me', 'Finance Legacy 2015')
    // The row it was opened from is the one shown.
    await expect(page.getByTestId('inventory-site-detail').getByRole('heading', { name: 'Finance Legacy 2015' })).toBeVisible()
    await page.getByTestId('manage-source').click()
    await page.getByRole('menuitemradio', { name: /Owned by Me/ }).click()
    await page.getByRole('textbox', { name: 'Search workspaces' }).fill('Project Orion Working')
    const team = page.getByTestId('inventory-rows').getByRole('button', { name: /Project Orion Working Group/ })
    // Choosing it opens it (the list folds away beside its details).
    await team.click()
    const detail = page.getByTestId('inventory-site-detail')
    await expect(detail.getByRole('heading', { name: 'Project Orion Working Group' })).toBeVisible()
    // Exact names: "Favourite" would otherwise also match "Add to favourites".
    await detail.getByRole('button', { name: 'Add to favourites', exact: true }).click()
    await expect(detail.getByRole('button', { name: 'Favourite', exact: true })).toBeVisible()
    // Wait for the star to be cleared on the server, so the next run finds it unset.
    const cleared = page.waitForResponse((r) => r.request().method() === 'DELETE' && r.url().includes('/favourite'))
    await detail.getByRole('button', { name: 'Favourite', exact: true }).click()
    await expect(detail.getByRole('button', { name: 'Add to favourites', exact: true })).toBeVisible()
    expect((await cleared).status()).toBe(204)
  })

  test('a waiting enrolment says who can decide it and where to follow it', async ({ page }) => {
    await asAmara(page)
    // The request itself is simulated: other tests expect this demo site to have none waiting.
    let request: Record<string, unknown> = {}
    await page.route('**/api/v1/me/workspaces/sites/demo-site-admin-panel', async (route) => {
      const res = await route.fetch({ headers: { ...route.request().headers(), 'x-polaris-user': AMARA } })
      await route.fulfill({
        response: res,
        json: {
          ...(await res.json()), canRequestEnrolment: false,
          enrolmentRequest: { id: 'enr-test', requestedBy: AMARA, status: 'Pending', createdAt: '2026-12-31T13:59:00Z', ...request },
        },
      })
    })
    const note = page.getByTestId('enrolment-pending-note')
    const open = async (r: Record<string, unknown>) => {
      request = r
      await page.goto('/')
      await openFromTab(page, 'Owned by Me', 'SiteFromAdminPanel')
      await expect(note).toBeVisible()
    }

    await open({ isOwnRequest: true, canDecide: false, approvers: ['aisha@example.com'], blockedReason: null })
    await expect(note).toContainText('Waiting for a decision from aisha@example.com.')
    await expect(note.getByRole('link')).toHaveAttribute('href', '/?view=my-requests&item=enr-test')

    await open({ isOwnRequest: true, canDecide: false, approvers: [], blockedReason: 'Nobody else is authorised to decide this request.' })
    await expect(note).toContainText('Nobody else is authorised')

    await open({ isOwnRequest: false, canDecide: true, approvers: ['aisha@example.com'], blockedReason: null })
    await expect(note.getByRole('link')).toHaveAttribute('href', '/?view=approvals&item=enr-test')
  })
})
