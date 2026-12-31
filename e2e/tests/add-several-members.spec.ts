import { expect, test, type Page } from '@playwright/test'

/**
 * Adding people to one of a site's SharePoint groups (UAT, 29 Dec 2026: an owner could be added to Visitors
 * again, and people only one at a time):
 * - several people are picked, then added together; one refusal doesn't stop the others and says why;
 * - someone who already owns the site, is already in the group or is already picked can't be picked;
 * - a registered Business Owner with no Microsoft 365 access is labelled, and can still be added;
 * - in every theme. Runs against the local in-memory API and removes what it adds.
 */
const API = process.env.API_URL ?? 'http://localhost:8000'
const ELEANOR = 'eleanor.vance@cloudaventa.onmicrosoft.com'
const PRIYA = 'priya.nair@cloudaventa.onmicrosoft.com'
const THEMES = ['classic', 'modern', 'signature-light', 'signature-dark'] as const
const CEDAR = 'FA-ProjectCedar-CONF'
const GROUP = `${API}/api/v1/workspaces/ws-cedar/groups/sitegroup:4`
const REFUSED = 'Tom Beckett is blocked by an information barrier.'
const headers = { 'x-polaris-user': ELEANOR }

async function openVisitors(page: Page, theme: string) {
  await page.goto('/')
  await page
    .locator('[data-sidebar="menu-button"], [data-sidebar="menu-sub-button"]')
    .filter({ hasText: 'Manage Workspace' })
    .first()
    .click()
  if (theme === 'classic') await page.getByRole('main').getByRole('button', { name: new RegExp(CEDAR) }).first().click()
  else {
    await page.getByRole('complementary', { name: 'Workspaces' }).getByRole('button', { name: new RegExp(CEDAR) }).click()
    await page.getByRole('navigation', { name: 'Workspace sections' }).getByRole('button', { name: 'Members' }).click()
  }
  const entry = page.getByTestId('access-entry').filter({ hasText: /projectcedar-conf Visitors/i })
  await expect(entry).toBeVisible({ timeout: 60_000 })
  if (theme === 'classic') await entry.getByRole('button', { name: /Manage members of/ }).click()
  else {
    await entry.getByRole('button', { name: /Actions for/ }).click()
    await page.getByRole('menuitem', { name: /Manage members of/ }).click()
  }
  const dialog = page.getByTestId('group-members-dialog')
  await expect(dialog.getByTestId('group-add')).toBeVisible()
  return dialog
}

test.describe('Adding several people to a SharePoint group', () => {
  test.afterEach(async ({ page }) => {
    const group = await (await page.request.get(GROUP, { headers })).json()
    for (const m of group.members)
      if (/^(sofia|amara|tom|priya)\./.test(m.email ?? '')) await page.request.delete(`${GROUP}/members/${m.id}`, { headers })
  })

  for (const theme of THEMES) {
    test(theme, async ({ page }) => {
      await page.addInitScript((t) => localStorage.setItem('polaris-ui-theme', t), theme)
      await page.route('**/api/v1/**', (route) => route.continue({ headers: { ...route.request().headers(), ...headers } }))
      // Priya: a registered Business Owner who holds nothing in Microsoft 365.
      await page.route('**/workspaces/ws-cedar/access', async (route) => {
        const response = await route.fetch({ headers: { ...route.request().headers(), ...headers } })
        const body = await response.json()
        body.businessOwners.push({ upn: PRIYA, position: 'Secondary' })
        await route.fulfill({ response, json: body })
      })
      // Tom: refused, as an information barrier would.
      await page.route('**/groups/*/members', (route) =>
        route.request().postDataJSON()?.principalId?.startsWith('tom.')
          ? route.fulfill({ status: 409, json: { detail: REFUSED } })
          : route.fallback(),
      )
      const dialog = await openVisitors(page, theme)
      const input = dialog.getByRole('combobox')
      const option = (name: string) => page.getByRole('option').filter({ hasText: name })
      const pick = async (name: string) => {
        await input.fill(name)
        await option(name).click()
        await expect(input).toHaveValue('')
      }

      // An owner of the site is shown, and can't be picked.
      await input.fill('James')
      await expect(option('James Whitfield')).toContainText('Already an owner')
      await expect(option('James Whitfield')).toHaveAttribute('aria-disabled', 'true')
      await page.screenshot({ path: `test-results/add-several-members/${theme}-owner.png` })

      await input.fill('Priya')
      await expect(option('Priya Nair')).toContainText('Business Owner')
      await expect(option('Priya Nair')).not.toHaveAttribute('aria-disabled', 'true')

      await pick('Sofia Marchetti')
      await pick('Tom Beckett')
      await pick('Amara Okafor')
      await expect(dialog.getByTestId('group-add-chip')).toHaveCount(3)
      await input.fill('Sofia')
      await expect(option('Sofia Marchetti')).toContainText('Selected')
      await input.fill('')
      await page.keyboard.press('Escape')
      await expect(page.getByRole('option')).toHaveCount(0)
      await page.screenshot({ path: `test-results/add-several-members/${theme}-picked.png` })

      await dialog.getByTestId('group-add-button').click()
      const result = dialog.getByTestId('group-add-result')
      await expect(result).toContainText('2 added.')
      await expect(result).toContainText(`Tom Beckett wasn’t added. ${REFUSED}`)
      await expect(dialog.getByTestId('group-add-chip')).toHaveCount(0)
      // The in-memory site groups list people by address, not name.
      const members = dialog.getByTestId('group-member')
      await expect(members.filter({ hasText: 'sofia.marchetti@' })).toHaveCount(1)
      await expect(members.filter({ hasText: 'amara.okafor@' })).toHaveCount(1)
      await expect(members.filter({ hasText: 'tom.beckett@' })).toHaveCount(0)
      await page.screenshot({ path: `test-results/add-several-members/${theme}-result.png` })

      await input.fill('Sofia')
      await expect(option('Sofia Marchetti')).toContainText('In group')
    })
  }

  test('the API refuses an owner too', async ({ page }) => {
    const res = await page.request.post(`${GROUP}/members`, { headers, data: { principalId: ELEANOR, kind: 'user' } })
    expect(res.status()).toBeGreaterThanOrEqual(400)
    expect((await res.json()).detail).toContain('already an owner of')
  })
})
