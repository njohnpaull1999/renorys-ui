import { expect, test } from '@playwright/test'

/**
 * My Tasks by type: My Requests has one section per type the person has requests of (Workspace,
 * Migration, Environment), each with its header and icon, open requests above completed ones.
 * The list is answered here, so the test needs no data and leaves none behind.
 */

const item = (id: string, module: string, title: string, open: boolean) => ({
  id, module, type: 'Request', title, status: open ? 'Awaiting Approval' : 'Completed',
  moduleStatus: open ? 'Awaiting Approval' : 'Completed', requester: 'eleanor.vance@cloudaventa.onmicrosoft.com',
  createdAt: '2026-12-28T09:00:00Z', updatedAt: '2026-12-30T10:00:00Z', view: 'my-requests', canDecide: false, detail: null, open,
})

for (const theme of ['modern', 'classic']) {
  test(`My Requests is split by type (${theme})`, async ({ page }) => {
    let items = [
      item('e1', 'environments', 'Claims Dev', true),
      item('m1', 'migration', 'HR file share', true),
      item('w1', 'workspace', 'Finance Planning', true),
      item('w2', 'workspace', 'Finance Legacy', false),
    ]
    await page.addInitScript((t) => localStorage.setItem('polaris-ui-theme', t), theme)
    await page.route('**/api/v1/me/requests', async (route) => {
      const real = await route.fetch()
      await route.fulfill({ response: real, json: { items, open: items.filter((i) => i.open).length } })
    })
    await page.goto('/?view=my-requests')
    const list = page.getByTestId('my-requests-page')
    await expect(list.getByRole('heading', { level: 2 })).toHaveText(['Workspace2', 'Migration1', 'Environment1'])
    await expect(list.getByRole('heading', { level: 2 }).locator('img')).toHaveCount(3)

    const workspace = page.getByTestId('my-requests-workspace')
    await expect(workspace.getByTestId('my-requests-open').getByTestId('my-request-row')).toContainText('Finance Planning')
    await expect(workspace.getByTestId('my-requests-completed').getByTestId('my-request-row')).toContainText('Finance Legacy')
    await expect(page.getByTestId('my-requests-migration').getByTestId('my-request-row')).toContainText('HR file share')
    await expect(page.getByTestId('my-requests-environments').getByTestId('my-request-row')).toContainText('Claims Dev')

    // A type with nothing in it has no header; one with only completed requests says nothing is open.
    items = [item('m2', 'migration', 'Legal archive', false)]
    await list.getByRole('button', { name: 'Refresh' }).click()
    await expect(list.getByRole('heading', { level: 2 })).toHaveText(['Migration1'])
    await expect(page.getByTestId('my-requests-migration').getByText('Nothing is open.')).toBeVisible()
  })
}
