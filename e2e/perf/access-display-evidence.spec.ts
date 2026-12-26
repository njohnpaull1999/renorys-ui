/**
 * Evidence only (not part of the suite): People and groups in Manage Workspaces, both themes.
 * PHASE=before (the old web) or after. Pictures go to EVIDENCE_DIR.
 */
import { expect, test, type Page } from '@playwright/test'

const DIR = process.env.EVIDENCE_DIR ?? 'test-results/access-evidence'
const PHASE = process.env.PHASE ?? 'after'
const CEDAR = 'FA-ProjectCedar-CONF'

async function open(page: Page, theme: string) {
  await page.addInitScript((t) => localStorage.setItem('polaris-ui-theme', t), theme)
  await page.setViewportSize({ width: 1500, height: 1100 })
  await page.goto('/')
  await page
    .locator('[data-sidebar="menu-button"], [data-sidebar="menu-sub-button"], a, button')
    .filter({ hasText: 'Manage Workspace' })
    .first()
    .click()
  await expect(page.getByRole('heading', { level: 1, name: 'Manage workspaces' })).toBeVisible()
  await page.getByRole('button', { name: new RegExp(`^${CEDAR}`) }).first().click()
  await expect(page.getByRole('heading', { level: 2, name: CEDAR })).toBeVisible()
  const access = page.getByTestId('workspace-access')
  await expect(access.getByTestId('access-entry').first()).toBeVisible()
  return access
}

for (const theme of ['modern', 'classic']) {
  test(`people and groups, ${theme}, ${PHASE}`, async ({ page }) => {
    const access = await open(page, theme)
    await access.scrollIntoViewIfNeeded()
    await access.screenshot({ path: `${DIR}/${PHASE}-${theme}-1-people-and-groups.png` })
    if (PHASE === 'before') return

    // The Owners group, in place: its Microsoft 365 owners claim, opened, and System Account (protected).
    const owners = access.getByRole('button', { name: /Show who is in .* Owners$/ })
    await owners.click()
    const ownersTree = access.locator('[data-testid="group-tree"]').first()
    await expect(ownersTree).toContainText('System Account')
    await ownersTree.getByRole('button', { name: /Owners/ }).first().click()
    await expect(access.getByTestId('group-tree-claim').first()).toBeVisible()
    // The Members and Visitors groups, in place.
    await access.getByRole('button', { name: /Show who is in .* Members$/ }).click()
    await access.getByRole('button', { name: /Show who is in .* Visitors$/ }).click()
    await expect(access.getByTestId('group-tree')).toHaveCount(3)
    const membersTree = access.locator('[data-testid="group-tree"]').nth(1)
    await membersTree.getByRole('button').first().click()
    await page.waitForTimeout(300)
    await access.screenshot({ path: `${DIR}/${PHASE}-${theme}-2-groups-expanded.png` })
  })
}
