import { expect, test, type Page } from '@playwright/test'

/**
 * "Review access" on a guest violation opens the files the guest can reach, with the guest named on
 * each, instead of every item with unique permissions. The violation and the scan are answered here,
 * so the test needs no data and leaves none behind.
 */

const API = process.env.API_URL ?? 'http://localhost:8000'
const ELEANOR = 'eleanor.vance@cloudaventa.onmicrosoft.com'
const member = { key: 'user:priya', displayName: 'Priya Shah', kind: 'user', roles: ['Edit'], email: 'priya.shah@cloudaventa.onmicrosoft.com', groupRef: null }
const guest = { key: 'user:i:0#.f|membership|sam_partner.com#ext#@cloudaventa.onmicrosoft.com', displayName: 'Sam Partner', kind: 'user', roles: ['Contribute'], email: null, groupRef: null }
const scope = (path: string, grants: object[]) => ({
  library: 'Documents', path, kind: 'file', url: 'https://example.com', grants, comparedWith: 'the site',
  changes: grants.map((grant) => ({ change: 'added', grant, previousRoles: [] })),
})
const ITEMS = [scope('Deal/Checklist.txt', [member, guest]), scope('Team/Plan.docx', [member])]

async function open(page: Page, theme: string, workspaceId: string, guests: number) {
  const scan = { workspaceId, status: 'complete', startedAt: '2027-01-01T01:00:00Z', finishedAt: '2027-01-01T01:01:00Z', lastCompleteAt: '2027-01-01T01:01:00Z', itemsScanned: 20, librariesScanned: 1, uniqueCount: 2, truncated: false, error: null }
  await page.addInitScript((t) => localStorage.setItem('polaris-ui-theme', t), theme)
  await page.route('**/api/v1/governance/violations**', (route) => route.fulfill({ json: [{
    id: `${workspaceId}:POL-001:`, workspaceId, workspaceName: 'x', workspaceTitle: 'x', workspaceType: 'Project', division: 'x',
    sensitivity: 'Strictly Confidential', status: 'Active', owners: [ELEANOR], ruleId: 'POL-001', rule: 'Strictly Confidential is internal-only',
    detail: 'Guest found.', remedy: 'Remove the guest.', severity: 'High', category: 'External access', stepKey: null, canResolve: false,
    action: { kind: 'access', label: 'Review access', tab: 'access' },
  }] }))
  await page.route(`**/workspaces/${workspaceId}/permission-scan/**`, async (route) => {
    const url = new URL(route.request().url())
    if (url.pathname.endsWith('/overview')) {
      return route.fulfill({ json: {
        scan, siteGrants: [], directSiteGrants: [], completeness: 'complete', lastCompleteAt: scan.lastCompleteAt, ageSeconds: 60, indexed: true,
        stats: { uniqueTotal: 2, detailed: 2, itemsScanned: 20, librariesScanned: 1, libraries: 0, folders: 0, files: 2, withAdded: 2, withRemoved: 0, withChanged: 0, samePeople: 0, groups: 0, guests, everyone: 0 },
      } })
    }
    if (url.pathname.endsWith('/items')) {
      const items = url.searchParams.get('principal') === 'guest' ? ITEMS.slice(0, 1) : ITEMS
      return route.fulfill({ json: { total: items.length, offset: 0, limit: 50, items } })
    }
    return route.fulfill({ json: { total: 0, nodes: [] } })
  })
  await page.goto('/?view=policy-violations')
  await page.getByTestId('violation-open').first().click()
}

for (const theme of ['modern', 'classic']) {
  test.describe(theme, () => {
    let id = ''
    test.beforeAll(async ({ request }) => {
      const list = await (await request.get(`${API}/api/v1/workspaces`, { headers: { 'x-polaris-user': ELEANOR } })).json()
      id = (Array.isArray(list) ? list : list.items).find((w: { siteUrl: string | null; archive?: { state: string } }) => w.siteUrl && (w.archive?.state ?? 'Active') === 'Active').id
    })

    test('Review access shows only the files the guest can reach, and names the guest', async ({ page }) => {
      await open(page, theme, id, 1)
      const results = page.getByTestId('permission-results')
      await expect(page.getByLabel('Who has access', { exact: true })).toHaveValue('guest')
      await expect(results.getByTestId('guest-on-item')).toHaveText(/Guest\s*Sam Partner · Contribute/)
      await expect(results).not.toContainText('Plan.docx')
      await expect(results).toBeInViewport()
      await page.screenshot({ path: `test-results/review-guest-access/${theme}.png` })

      // In the item: the guest first, marked.
      await results.getByRole('button', { name: /Checklist/ }).click()
      const everyone = page.getByRole('dialog').getByRole('listitem').filter({ hasText: 'Sam Partner' }).last()
      await expect(everyone).toContainText('Guest')
      await page.keyboard.press('Escape')

      // Asked for again after the filter was cleared, it is set again.
      await page.getByLabel('Who has access', { exact: true }).selectOption('')
      await page.getByTestId('violation-action-access').click()
      await expect(page.getByLabel('Who has access', { exact: true })).toHaveValue('guest')
    })

    test('with no guest found, the whole list stays', async ({ page }) => {
      await open(page, theme, id, 0)
      await expect(page.getByTestId('permission-filters')).toBeVisible()
      await expect(page.getByLabel('Who has access', { exact: true })).toHaveValue('')
    })
  })
}
