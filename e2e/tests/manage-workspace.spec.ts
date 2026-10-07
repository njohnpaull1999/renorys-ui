import { expect, test, type Page } from '@playwright/test'

/**
 * Manage Workspace: the page's existing behaviour, checked through the real UI
 * against the real (local, in-memory) API. Behaviour only, not pixels.
 *
 * The access test adds a member and revokes them again, so it changes
 * Microsoft 365 wherever the API is wired to it. It is therefore excluded in
 * production mode (playwright.config.ts), like create-workspace.spec.ts.
 */

const API_URL = process.env.API_URL ?? 'http://localhost:8000'
const CEDAR = 'FA-ProjectCedar-CONF'

async function openManage(page: Page) {
  await page.goto('/')
  await page
    .locator('[data-sidebar="menu-button"], [data-sidebar="menu-sub-button"]')
    .filter({ hasText: 'Manage Workspace' })
    .first()
    .click()
  await expect(page.getByRole('heading', { level: 1, name: 'Manage workspaces' })).toBeVisible()
}

const list = (page: Page) => page.getByRole('complementary', { name: 'Workspaces' })

async function select(page: Page, name: string) {
  await list(page).getByRole('button', { name: new RegExp(name) }).click()
  await expect(page.getByRole('heading', { level: 2, name })).toBeVisible()
}

test.describe('manage workspace', () => {
  test('searches, filters and selects workspaces', async ({ page }) => {
    await openManage(page)
    const panel = list(page)

    const all = panel.getByRole('button', { name: /^All \(\d+\)$/ })
    await expect(all).toHaveAttribute('aria-pressed', 'true')
    const rows = panel.getByRole('listitem')
    // Wait for the list to load before reading its count.
    await expect.poll(async () => Number((await all.innerText()).match(/\d+/)![0])).toBeGreaterThan(1)
    const total = Number((await all.innerText()).match(/\d+/)![0])

    // By name.
    const search = panel.getByRole('textbox', { name: 'Search workspaces' })
    await search.fill('Cedar')
    await expect(rows).toHaveCount(1)
    await expect(rows.first()).toContainText(CEDAR)

    // By owner.
    await search.fill('whitfield')
    await expect(rows.filter({ hasText: CEDAR })).toHaveCount(1)

    // By division name.
    await search.fill('Five Arrows')
    await expect(rows.filter({ hasText: CEDAR })).toHaveCount(1)

    await search.fill('')
    await expect(rows).toHaveCount(total)

    // Filters toggle, and "Not scanned" matches its count.
    const notScanned = panel.getByRole('button', { name: /^Not scanned \(\d+\)$/ })
    await notScanned.click()
    await expect(notScanned).toHaveAttribute('aria-pressed', 'true')
    await expect(all).toHaveAttribute('aria-pressed', 'false')
    const expected = Number((await notScanned.innerText()).match(/\d+/)![0])
    if (expected > 0) await expect(rows).toHaveCount(expected)
    await panel.getByRole('button', { name: /^Unique perms \(\d+\)$/ }).click()
    await all.click()

    // Choosing a workspace folds the list into a rail; the rail brings it back.
    await select(page, CEDAR)
    await expect(list(page)).toBeHidden()
    await page.getByTestId('workspace-list-expand').click()
    await expect(list(page).getByRole('button', { name: new RegExp(CEDAR) })).toHaveAttribute('aria-current', 'true')
  })

  test('tabs, actions menu and key information', async ({ page }) => {
    await openManage(page)
    await select(page, CEDAR)

    await expect(page.getByRole('heading', { name: 'Key information' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'People and groups' })).toBeVisible()
    await expect(page.getByTestId('unique-permissions')).toBeVisible()

    const tabs = page.getByRole('navigation', { name: 'Workspace sections' })
    await tabs.getByRole('button', { name: 'Members' }).click()
    await expect(page.getByRole('heading', { name: 'People and groups' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Key information' })).toHaveCount(0)
    await expect(page.getByTestId('unique-permissions')).toHaveCount(0)

    await tabs.getByRole('button', { name: 'Access' }).click()
    await expect(page.getByTestId('unique-permissions')).toBeVisible()
    await expect(page.getByRole('heading', { name: 'People and groups' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: /^(Scan|Scan again)$/ })).toBeVisible()

    for (const name of ['Policies', 'Activity', 'Settings']) {
      await expect(tabs.getByRole('button', { name })).toBeDisabled()
    }
    await tabs.getByRole('button', { name: 'Overview' }).click()
    await expect(page.getByRole('heading', { name: 'Key information' })).toBeVisible()

    // The site link is real.
    const site = page.getByRole('link', { name: /sharepoint\.com/ })
    await expect(site).toHaveAttribute('href', /^https:\/\//)
    await expect(site).toHaveAttribute('target', '_blank')

    await page.getByRole('button', { name: 'Actions', exact: true }).click()
    await expect(page.getByRole('menuitem', { name: 'Open site in SharePoint' })).toBeEnabled()
    await expect(page.getByRole('menuitem', { name: 'Copy site URL' })).toBeEnabled()
    // Unsupported actions stay disabled.
    await expect(page.getByRole('menuitem', { name: /Reclassify/ })).toHaveAttribute('aria-disabled', 'true')
    await expect(page.getByRole('menuitem', { name: /Archive workspace/ })).toHaveAttribute('aria-disabled', 'true')
    await page.keyboard.press('Escape')
  })

  test('adds a member, then revokes them with confirmation', async ({ page }) => {
    const calls: string[] = []
    page.on('request', (r) => {
      if (r.url().startsWith(API_URL) && r.url().includes('/access')) calls.push(`${r.method()} ${r.url().slice(API_URL.length)}`)
    })
    await openManage(page)
    await select(page, CEDAR)

    const access = page.getByTestId('workspace-access')
    const entries = access.getByTestId('access-entry')
    await expect(entries.first()).toBeVisible()

    // POL-003: the minimum number of owners can't be revoked.
    const owners = entries.filter({ hasText: 'Microsoft 365 group owners' })
    const ownerName = (await owners.first().locator('span.font-medium').first().innerText()).trim()
    await access.getByRole('button', { name: `Actions for ${ownerName}` }).click()
    await expect(page.getByRole('menuitem', { name: `Revoke ${ownerName}` })).toHaveAttribute('aria-disabled', 'true')
    await page.keyboard.press('Escape')

    // Add a person as a Member.
    const picker = access.getByRole('combobox', { name: 'Person or group to add' })
    await picker.fill('Priya')
    await page.getByRole('option', { name: /Priya Nair/ }).click()
    await access.getByRole('group', { name: 'Role' }).getByRole('button', { name: 'Member' }).click()
    await access.getByRole('button', { name: 'Add', exact: true }).click()
    const priya = entries.filter({ hasText: 'Priya Nair' })
    await expect(priya).toHaveCount(1)
    await expect(priya).toContainText('Member')

    // Revoke, through the row menu and the confirmation step.
    await access.getByRole('button', { name: 'Actions for Priya Nair' }).click()
    await page.getByRole('menuitem', { name: 'Revoke Priya Nair' }).click()
    await access.getByRole('button', { name: 'Cancel' }).click()
    await expect(priya).toHaveCount(1)
    await access.getByRole('button', { name: 'Actions for Priya Nair' }).click()
    await page.getByRole('menuitem', { name: 'Revoke Priya Nair' }).click()
    await access.getByRole('button', { name: 'Revoke now' }).click()
    await expect(priya).toHaveCount(0)

    expect(calls.some((c) => c.startsWith('POST ') || c.startsWith('PUT '))).toBe(true)
    expect(calls.some((c) => c.startsWith('DELETE '))).toBe(true)
  })
})
