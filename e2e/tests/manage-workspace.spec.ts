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
  test('one registered-workspace list: All Workspaces first, the four views, searches and filters', async ({ page }) => {
    await openManage(page)
    const panel = list(page)

    // One list, opening on All Workspaces: no "RENORYS workspaces" list and no "My sites and Teams" heading.
    const picker = panel.getByTestId('manage-source')
    await expect(picker).toContainText('All Workspaces')
    await picker.click()
    await expect(page.getByRole('menuitemradio')).toHaveText([
      /^All Workspaces/,
      /^Owned by Me/,
      /^Shared with Me/,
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
      /^(Managed|Registered only|Enrolment pending)/,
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

    // Microsoft 365 owners are shown inside the SharePoint Owners group (Members view simplification);
    // a Business Owner can't be revoked there: that is an ownership change request.
    await access.getByRole('button', { name: /Show who is in .* Owners$/ }).click()
    const ownerClaim = access.locator('[data-testid="group-tree-claim"][data-claim="owners"]').first()
    await expect(ownerClaim).toBeVisible()
    const ownerName = (await ownerClaim.locator('span.text-foreground').first().innerText()).trim()
    await ownerClaim.getByRole('button', { name: `Actions for ${ownerName}` }).click()
    await expect(page.getByRole('menuitem', { name: `Revoke ${ownerName}` })).toHaveAttribute('aria-disabled', 'true')
    await page.keyboard.press('Escape')
    await access.getByRole('button', { name: /Hide who is in .* Owners$/ }).click()

    // Add a person as a Member.
    const picker = access.getByRole('combobox', { name: 'Person or group to add' })
    await picker.fill('Priya')
    await page.getByRole('option', { name: /Priya Nair/ }).click()
    await access.getByRole('group', { name: 'Role' }).getByRole('button', { name: 'Member' }).click()
    await access.getByRole('button', { name: 'Add', exact: true }).click()
    // Shown once, inside the SharePoint Members group, through the Microsoft 365 members claim.
    await access.getByRole('button', { name: /Show who is in .* Members$/ }).click()
    const priya = access.locator('[data-testid="group-tree-claim"][data-claim="members"]').filter({ hasText: 'Priya Nair' })
    await expect(priya).toHaveCount(1)
    await expect(priya).toContainText('Via Microsoft 365 group members')

    // Revoke, through the row menu and the confirmation step.
    await priya.getByRole('button', { name: 'Actions for Priya Nair' }).click()
    await page.getByRole('menuitem', { name: 'Revoke Priya Nair' }).click()
    await access.getByRole('button', { name: 'Cancel' }).click()
    await expect(priya).toHaveCount(1)
    await priya.getByRole('button', { name: 'Actions for Priya Nair' }).click()
    await page.getByRole('menuitem', { name: 'Revoke Priya Nair' }).click()
    await access.getByRole('button', { name: 'Revoke now' }).click()
    await expect(priya).toHaveCount(0)

    expect(calls.some((c) => c.startsWith('POST ') || c.startsWith('PUT '))).toBe(true)
    expect(calls.some((c) => c.startsWith('DELETE '))).toBe(true)
  })
})

/**
 * People and groups, read only (Members view simplification, 13 Dec): RENORYS Business Owners once at
 * the top, then only the SharePoint groups at their real level, collapsed, opened in place with the
 * Microsoft 365 claims as the people behind them. No separate Microsoft 365 owners, members or site
 * administrator sections; SharePoint's System Account isn't listed. Both themes. Changes nothing.
 */
for (const theme of ['modern', 'classic']) {
  test(`people and groups show business owners and open groups in place (${theme})`, async ({ page }) => {
    await page.addInitScript((t) => localStorage.setItem('polaris-ui-theme', t), theme)
    await openManage(page)
    await page.getByRole('button', { name: new RegExp(`^${CEDAR}`) }).first().click()
    await expect(page.getByRole('heading', { level: 2, name: CEDAR })).toBeVisible()
    const access = page.getByTestId('workspace-access')

    const owners = access.getByTestId('business-owner')
    await expect(owners).toHaveCount(2)
    await expect(owners.nth(0)).toContainText('Primary Business Owner')
    await expect(owners.nth(1)).toContainText('Secondary Business Owner')

    await expect(access).toContainText('Full control')
    for (const gone of ['m365-owners', 'members', 'technical', 'site-admins']) {
      await expect(access.getByTestId(`access-section-${gone}`)).toHaveCount(0)
    }
    // The SharePoint groups, collapsed until opened.
    await expect(access.getByTestId('access-section-site-groups').getByTestId('access-entry')).toHaveCount(3)
    await expect(access.getByTestId('group-tree')).toHaveCount(0)

    // The SharePoint Owners group, opened in place: no dialog, no tabs.
    await access.getByRole('button', { name: /Show who is in .* Owners$/ }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    const tree = access.getByTestId('group-tree').first()
    await expect(tree.getByTestId('group-tree-summary')).toContainText('3 direct members')
    await expect(tree).not.toContainText('System Account')

    // Its Microsoft 365 owners claim is shown as the people behind it, with no separate heading to
    // open (the redundant Owners / Members headings removed; addendum D, outstanding corrections).
    const claim = tree.locator('[data-testid="group-tree-claim"][data-claim="owners"]')
    await expect(claim.filter({ hasText: 'Eleanor Vance' })).toHaveCount(1)
    await expect(claim.filter({ hasText: 'James Whitfield' })).toHaveCount(1)
    await expect(claim.first()).toContainText('Via Microsoft 365 group owners')

    // Visitors, in place, at Read.
    await access.getByRole('button', { name: /Show who is in .* Visitors$/ }).click()
    await expect(access.getByTestId('group-tree')).toHaveCount(2)
    await expect(access.getByTestId('group-tree').nth(1)).toContainText('Tom Beckett')

    await access.getByRole('button', { name: /Hide who is in .* Owners$/ }).click()
    await expect(access.getByTestId('group-tree')).toHaveCount(1)
  })
}

/**
 * Members view simplification (13 Dec): an AD group given access opens the existing group dialog with
 * its Owners and Members tabs, and a nested group inside it opens the same way. Membership is
 * read-only where the viewer isn't an Entra owner of the group. Both themes; the grant is revoked
 * again at the end.
 */
for (const theme of ['modern', 'classic']) {
  test(`an AD group opens its owners and members tabs, nested groups too (${theme})`, async ({ page }) => {
    await page.addInitScript((t) => localStorage.setItem('polaris-ui-theme', t), theme)
    await openManage(page)
    await page.getByRole('button', { name: new RegExp(`^${CEDAR}`) }).first().click()
    await expect(page.getByRole('heading', { level: 2, name: CEDAR })).toBeVisible()
    const access = page.getByTestId('workspace-access')
    const GROUP = 'IT-UniquePermission-DemoGroup'

    await access.getByRole('combobox', { name: 'Person or group to add' }).fill('UniquePermission')
    await page.getByRole('option', { name: new RegExp(GROUP) }).click()
    await access.getByRole('group', { name: 'Role' }).getByRole('button', { name: 'Read' }).click()
    await access.getByRole('button', { name: 'Add', exact: true }).click()
    const row = access.getByTestId('access-section-additional').getByTestId('access-entry').filter({ hasText: GROUP })
    await expect(row).toHaveCount(1)

    // Selecting the group opens its Owners and Members tabs.
    await access.getByRole('button', { name: `Open ${GROUP}: owners and members` }).first().click()
    const dialog = page.getByTestId('group-members-dialog')
    await expect(dialog.getByTestId('group-tab-owners')).toBeVisible()
    await expect(dialog.getByTestId('group-tab-members')).toBeVisible()
    await dialog.getByTestId('group-tab-owners').click()
    await expect(dialog).toContainText('Amara Okafor')
    await dialog.getByTestId('group-tab-members').click()

    // UAT, 22 Dec: a small refresh icon beside the tabs reads this group only from Microsoft 365, nothing wider.
    const refresh = dialog.getByTestId('group-refresh')
    await expect(refresh).toBeVisible()
    await expect(refresh).toHaveAccessibleName(`Refresh ${GROUP} owners and members`)
    const reads: string[] = []
    const watch = (r: import('@playwright/test').Request) => {
      if (r.method() !== 'GET' || !r.url().includes('/api/v1/')) return
      const u = new URL(r.url())
      // The bell's poll and a late answer to the picker's earlier search aren't the refresh's doing.
      if (!u.pathname.endsWith('/notifications') && !u.pathname.endsWith('/directory/principals')) reads.push(u.pathname + u.search)
    }
    page.on('request', watch)
    await refresh.click()
    await expect(refresh).toBeEnabled()
    await expect(dialog.getByTestId('group-tab-owners')).toBeVisible()
    page.off('request', watch)
    expect(reads).toHaveLength(1)
    expect(reads[0]).toMatch(/\/groups\/[^/?]+\?.*refresh=true/)

    // The nested group opens with the same two tabs, read-only for someone who doesn't own it in Entra.
    await dialog.getByRole('button', { name: 'Open IT-FranceUsers', exact: true }).click()
    await expect(dialog.getByTestId('group-tab-owners')).toBeVisible()
    await expect(dialog.getByRole('combobox', { name: /Person or group to add to IT-FranceUsers/ })).toHaveCount(0)
    await page.keyboard.press('Escape')

    // Clean up: revoke the grant again.
    if (theme === 'modern') {
      await access.getByRole('button', { name: `Actions for ${GROUP}` }).click()
      await page.getByRole('menuitem', { name: `Revoke ${GROUP}` }).click()
    } else {
      await row.getByRole('button', { name: `Revoke ${GROUP}` }).click()
    }
    await access.getByRole('button', { name: 'Revoke now' }).click()
    await expect(row).toHaveCount(0)
  })
}

/**
 * Part 6, addendum C: Unique Permissions read from the stored inventory: figures, the date and
 * completeness of the last successful scan, a tree read one level at a time, search and filters over
 * a server-paged list, the existing side sheet, and an Excel export that starts no scan. Both themes.
 */
for (const theme of ['modern', 'classic']) {
  test(`unique permissions: figures, lazy tree, search and export (${theme})`, async ({ page }) => {
    await page.addInitScript((t) => localStorage.setItem('polaris-ui-theme', t), theme)
    await openManage(page)
    await page.getByRole('button', { name: new RegExp(`^${CEDAR}`) }).first().click()
    await expect(page.getByRole('heading', { level: 2, name: CEDAR })).toBeVisible()
    const panel = page.getByTestId('unique-permissions')

    await panel.getByRole('button', { name: /^(Scan|Scan again)$/ }).click()
    await expect(panel.getByTestId('inventory-freshness')).toContainText('Complete', { timeout: 30_000 })
    await expect(panel.getByTestId('inventory-freshness')).toContainText('Last successful scan')
    await expect(panel.getByTestId('permission-stats')).toContainText('Unique items')

    // The only library opens by itself; its folder is read only then, and opens the side sheet.
    const tree = panel.getByRole('list', { name: 'Items with their own permissions' })
    await expect(tree.getByRole('button', { name: /Deal Room/ })).toBeVisible()
    await tree.getByRole('button', { name: /Deal Room/ }).click()
    const sheet = page.getByRole('dialog', { name: /Permissions for this item|Deal Room/ })
    await expect(sheet).toContainText('Legal Reviewers')
    // A security group opens in place, as on the site.
    await sheet.getByRole('button', { name: /Show who is in Legal Reviewers/ }).first().click()
    await expect(sheet.locator('[data-testid^="group-tree"]').first()).toBeVisible()
    // Its owners show at once, as on the group dialog's Owners tab (UAT, 27 Dec); the toggle still hides them.
    const toggle = sheet.getByTestId('group-tree-owners-toggle').first()
    if (await toggle.count()) {
      await expect(toggle).toHaveAttribute('aria-expanded', 'true')
      await expect(sheet.getByTestId('group-tree-owners').first()).toBeVisible()
      await toggle.click()
      await expect(sheet.getByTestId('group-tree-owners')).toHaveCount(0)
    }
    await page.keyboard.press('Escape')

    // Search and filters page on the server.
    await panel.getByLabel('Who has access').selectOption('security group')
    const results = panel.getByTestId('permission-results')
    await expect(results).toContainText('Deal Room')
    await expect(results).toContainText('1–1 of 1')
    await panel.getByLabel('Search unique permissions').fill('no such thing anywhere')
    await expect(results).toContainText('Nothing matches.')
    await panel.getByLabel('Search unique permissions').fill('')
    await panel.getByLabel('Who has access').selectOption('')
    await expect(tree).toBeVisible()

    // Export: a workbook from the stored results, no new scan.
    const download = page.waitForEvent('download')
    await panel.getByRole('button', { name: 'Export to Excel' }).click()
    expect((await download).suggestedFilename()).toMatch(/\.xlsx$/)
    await expect(panel.getByRole('button', { name: 'Scan again' })).toBeEnabled()
  })
}
