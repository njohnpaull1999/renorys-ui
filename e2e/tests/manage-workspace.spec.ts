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
  test('one registered-workspace list: All Workspaces first, the seven views, searches and filters', async ({ page }) => {
    await openManage(page)
    const panel = list(page)

    // One list, opening on All Workspaces: no "RENORYS workspaces" list and no "My sites and Teams" heading.
    const picker = panel.getByTestId('manage-source')
    await expect(picker).toContainText('All Workspaces')
    await picker.click()
    await expect(page.getByRole('menuitemradio')).toHaveText([
      /^All Workspaces/,
      /^Sites I Own/,
      /^Teams I Own/,
      /^Sites I Have Access To/,
      /^Teams I Belong To/,
      /^Manage My Other Sites/,
      /^Favourites/,
    ])
    await expect(page.getByText('RENORYS workspaces')).toHaveCount(0)
    await expect(page.getByText('My sites and Teams')).toHaveCount(0)
    await page.keyboard.press('Escape')

    // The counter is the list's rows, and every row carries its governance status.
    const rows = panel.getByTestId('inventory-rows').getByRole('listitem').filter({ has: page.getByTestId('inventory-row-governance') })
    await expect.poll(async () => /\((\d+)\)/.test(await picker.innerText())).toBe(true)
    const total = Number((await picker.innerText()).match(/\((\d+)\)/)![1])
    expect(total).toBeGreaterThan(0)
    if (total <= 50) await expect(rows).toHaveCount(total)
    await expect(rows.first().getByTestId('inventory-row-governance')).toContainText(
      /Managed by RENORYS|Not managed by RENORYS|Enrolment pending/,
    )

    // By name.
    const search = panel.getByRole('textbox', { name: 'Search workspaces' })
    await search.fill('Cedar')
    await expect(rows).toHaveCount(1)
    await expect(rows.first()).toContainText(CEDAR)
    await search.fill('')
    if (total <= 50) await expect(rows).toHaveCount(total)

    // The permission filters toggle.
    const all = panel.getByRole('button', { name: 'All', exact: true })
    await expect(all).toHaveAttribute('aria-pressed', 'true')
    const notScanned = panel.getByRole('button', { name: 'Not scanned', exact: true })
    await notScanned.click()
    await expect(notScanned).toHaveAttribute('aria-pressed', 'true')
    await expect(all).toHaveAttribute('aria-pressed', 'false')
    await panel.getByRole('button', { name: 'Unique perms', exact: true }).click()
    await all.click()

    // Choosing a workspace folds the list into a rail; the rail brings it back.
    await select(page, CEDAR)
    await expect(list(page)).toBeHidden()
    await page.getByTestId('workspace-list-expand').click()
    await expect(list(page).getByRole('button', { name: new RegExp(CEDAR) })).toHaveAttribute('aria-current', 'true')
  })

  test('Manage Workspaces and My Workspaces show the same counters', async ({ page }) => {
    await openManage(page)
    const picker = list(page).getByTestId('manage-source')
    await expect.poll(async () => /\((\d+)\)/.test(await picker.innerText())).toBe(true)
    await picker.click()
    const manageCounts: Record<string, string> = {}
    for (const option of await page.getByRole('menuitemradio').all()) {
      const text = (await option.innerText()).replace(/\s+/g, ' ').trim()
      const m = text.match(/^(.*?)\s*(\d+)$/)
      if (m) manageCounts[m[1]] = m[2]
    }
    await page.keyboard.press('Escape')
    expect(Object.keys(manageCounts)).toContain('All Workspaces')

    await page
      .locator('[data-sidebar="menu-button"], [data-sidebar="menu-sub-button"]')
      .filter({ hasText: 'My Workspaces' })
      .first()
      .click()
    for (const [label, count] of Object.entries(manageCounts)) {
      await expect(page.getByRole('tab', { name: new RegExp(`^${label}`) }).first()).toContainText(count)
    }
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
