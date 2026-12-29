import { expect, test, type Page } from '@playwright/test'

/**
 * The workspace Sort menu, both themes: My Workspaces and Manage Workspaces open on Newest first,
 * list in the order the service pages in (so it holds across pages, search and filters), and the
 * person's choice is shared by both lists and remembered between visits. Read-only.
 *
 * Signs in as Eleanor through the local header identity.
 */

const ELEANOR = 'eleanor.vance@cloudaventa.onmicrosoft.com'
const API_URL = process.env.API_URL ?? 'http://localhost:8000'
type Sort = 'newest' | 'oldest' | 'name' | 'name-desc' | 'active'

/** The service's order for a sort, every page (small pages, so paging is exercised). */
async function served(page: Page, sort: Sort, q = '', limit = 100): Promise<string[]> {
  const names: string[] = []
  let cursor: string | null = null
  for (let n = 0; n < 200; n++) {
    const params = new URLSearchParams({ view: 'all', limit: String(limit), sort })
    if (q) params.set('q', q)
    if (cursor) params.set('cursor', cursor)
    const r = await page.request.get(`${API_URL}/api/v1/me/workspaces?${params}`, { headers: { 'x-polaris-user': ELEANOR } })
    expect(r.status()).toBe(200)
    const body = (await r.json()) as { items: { name: string }[]; nextCursor: string | null }
    names.push(...body.items.map((i) => i.name))
    cursor = body.nextCursor
    if (!cursor) return names
  }
  throw new Error('paging did not end')
}

async function open(page: Page, theme: 'modern' | 'classic', view: string) {
  await page.addInitScript((t) => localStorage.setItem('polaris-ui-theme', t), theme)
  await page.route('**/api/v1/**', (route) =>
    route.continue({ headers: { ...route.request().headers(), 'x-polaris-user': ELEANOR } }),
  )
  await page.goto(`/?view=${view}`)
}

const myRows = (page: Page) =>
  page.getByTestId('my-workspaces-panel').getByTestId('my-workspace-row').locator('td:first-child button')
const manageRows = (page: Page) =>
  page.getByTestId('inventory-rows').getByTestId('inventory-row-name')

async function pick(page: Page, label: string) {
  await page.getByTestId('workspace-sort').click()
  await page.getByRole('menuitemradio', { name: label }).click()
  await expect(page.getByTestId('workspace-sort')).toContainText(label)
}

test.describe('workspace sort', () => {
  test.skip(!!process.env.PRODUCTION, 'local demo identities only')
  test.setTimeout(240_000)

  test('the service pages every order consistently, with search', async ({ page }) => {
    const newest = await served(page, 'newest')
    expect(newest.length).toBeGreaterThan(3)
    // Small pages give exactly the order of one large page (the database's own collation decides
    // the name order; paging must not change it).
    for (const sort of ['newest', 'oldest', 'name', 'name-desc', 'active'] as const) {
      expect(await served(page, sort, '', 20), sort).toEqual(await served(page, sort))
    }
    const byName = await served(page, 'name')
    expect(await served(page, 'name-desc')).toEqual([...byName].reverse())
    expect([...(await served(page, 'oldest'))].sort()).toEqual([...newest].sort())
    expect([...(await served(page, 'active'))].sort()).toEqual([...newest].sort())
    // Search keeps the order: the matches, in the same relative order as the whole list.
    const term = newest[0].slice(0, 3)
    const matches = await served(page, 'newest', term)
    expect(matches).toEqual(newest.filter((n) => matches.includes(n)))
  })

  for (const theme of ['modern', 'classic'] as const) {
    test(`${theme}: Newest first by default, one remembered choice for My and Manage Workspaces`, async ({ page }) => {
      await open(page, theme, 'my-workspaces')
      await page.evaluate(() => localStorage.removeItem('renorys-workspace-sort'))
      await page.reload()

      const sortMenu = page.getByTestId('workspace-sort')
      await expect(sortMenu).toContainText('Newest first')
      const newest = await served(page, 'newest')
      await expect(myRows(page).first()).toBeVisible()
      await expect(myRows(page)).toHaveText(newest.map((n) => new RegExp(escape(n))))

      await sortMenu.click()
      await expect(page.getByRole('menuitemradio')).toHaveText([
        'Newest first',
        'Oldest first',
        'Name (A–Z)',
        'Name (Z–A)',
        'Recently active',
      ])
      await page.keyboard.press('Escape')

      await pick(page, 'Name (A–Z)')
      const byName = await served(page, 'name')
      await expect(myRows(page)).toHaveText(byName.map((n) => new RegExp(escape(n))))

      // Remembered between visits.
      await page.reload()
      await expect(page.getByTestId('workspace-sort')).toContainText('Name (A–Z)')
      await expect(myRows(page)).toHaveText(byName.map((n) => new RegExp(escape(n))))

      // The same choice in Manage Workspaces; a change there carries back.
      await page.goto('/?view=manage-workspace')
      await expect(page.getByTestId('workspace-sort')).toContainText('Name (A–Z)')
      await expect(manageRows(page)).toHaveText(byName.map((n) => new RegExp(escape(n))))
      await pick(page, 'Oldest first')
      await expect(manageRows(page)).toHaveText((await served(page, 'oldest')).map((n) => new RegExp(escape(n))))
      await page.goto('/?view=my-workspaces')
      await expect(page.getByTestId('workspace-sort')).toContainText('Oldest first')

      await page.evaluate(() => localStorage.removeItem('renorys-workspace-sort'))
    })
  }
})

function escape(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}
