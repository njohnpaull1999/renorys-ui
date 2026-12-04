import { expect, test, type Page } from '@playwright/test'

/**
 * Identity, Roles & Licensing (Phase 7): the directory, roles, assigning a
 * role with its licence impact, Explain Access, and the area refused to people
 * without identity permissions. Removes the assignments it makes.
 */

const GOV = 'gov.admin@cloudaventa.onmicrosoft.com'
const TOM = 'tom.beckett@cloudaventa.onmicrosoft.com'
const API = process.env.API_URL ?? 'http://localhost:8000'

async function as(page: Page, upn: string) {
  await page.unrouteAll({ behavior: 'ignoreErrors' })
  await page.route('**/api/v1/**', (route) =>
    route.continue({ headers: { ...route.request().headers(), 'x-polaris-user': upn } }),
  )
}

test.describe('identity, roles and licensing', () => {
  test.skip(!!process.env.PRODUCTION, 'local demo identities only')

  test.afterEach(async ({ request }) => {
    for (const role of ['builtin:migration-engineer', 'builtin:migration-reviewer']) {
      const list = await request.get(`${API}/api/v1/identity/assignments?role=${role}`, { headers: { 'x-polaris-user': GOV } })
      for (const a of (await list.json()) as { id: string; origin: string }[]) {
        if (a.origin === 'direct') await request.delete(`${API}/api/v1/identity/assignments/${a.id}?reason=e2e`, { headers: { 'x-polaris-user': GOV } })
      }
    }
  })

  test('an administrator assigns two roles at different scopes and explains access', async ({ page }) => {
    await as(page, GOV)
    await page.goto('/?view=licensing')
    const root = page.getByTestId('identity-page')
    await expect(root.getByRole('heading', { level: 1, name: 'Identity, Roles & Licensing' })).toBeVisible()
    await expect(root.getByTestId('identity-figures')).toBeVisible()

    await root.getByRole('tab', { name: 'Users' }).click()
    const users = root.getByTestId('identity-users')
    await users.getByLabel('Search users').fill('hannah')
    await expect(users.getByRole('button', { name: 'Hannah Cho' })).toBeVisible()
    await users.getByLabel('Search users').fill('')
    await users.getByLabel('Account type').selectOption('guest')
    await expect(users.getByText(/Alex Morgan/)).toBeVisible()
    await users.getByLabel('Account type').selectOption('')

    await users.getByLabel('Search users').fill('marcus')
    await users.getByRole('button', { name: 'Marcus Lee' }).click()
    const sheet = page.getByTestId('user-sheet')
    await sheet.getByRole('button', { name: 'Assign role' }).click()

    const dialog = page.getByTestId('assign-role-dialog')
    // Two roles in one request, each at its own scope: engineer for Finance, reviewer for IT.
    await dialog.getByLabel('Search roles').fill('migration')
    await dialog.getByRole('checkbox', { name: 'Migration Engineer' }).check()
    await dialog.getByRole('checkbox', { name: 'Migration Reviewer' }).check()
    await dialog.getByRole('combobox', { name: 'Scope for Migration Engineer' }).selectOption('division')
    await dialog.getByRole('combobox', { name: 'Division for Migration Engineer' }).selectOption('FIN')
    await dialog.getByRole('combobox', { name: 'Scope for Migration Reviewer' }).selectOption('division')
    await dialog.getByRole('combobox', { name: 'Division for Migration Reviewer' }).selectOption('IT')
    await dialog.getByLabel('Business justification').fill('Runs the Finance file share migration.')
    const impact = dialog.getByTestId('licence-impact')
    await expect(impact).toContainText('Migration Engineer, Migration Reviewer')
    // One person, one Migration seat, however many roles.
    await expect(impact.getByRole('row', { name: /Migration/ })).toContainText('+1')
    await dialog.getByTestId('assign-role-submit').click()
    await expect(page.getByRole('status')).toContainText('2 roles assigned')

    await root.getByRole('tab', { name: 'Effective Permissions' }).click()
    const eff = root.getByTestId('identity-effective')
    await eff.getByLabel('Find a person').fill('marcus')
    await eff.getByRole('button', { name: /Marcus Lee/ }).click()
    await eff.getByLabel('Operation').selectOption('migration.execute')
    await eff.getByLabel('Resource').selectOption('division')
    await eff.getByLabel('Resource id').fill('IT')
    await eff.getByTestId('explain-run').click()
    await expect(eff.getByTestId('explain-result')).toContainText('Not allowed')
    await expect(eff.getByTestId('explain-result')).toContainText('Resource scope')
  })

  test('the area is refused to people without identity permissions', async ({ page }) => {
    await as(page, TOM)
    await page.goto('/?view=licensing')
    await expect(page.getByText('Not part of your RENORYS services')).toBeVisible()
    await expect(page.getByTestId('identity-page')).toHaveCount(0)
    // Nor is it offered in the navigation.
    await expect(page.getByRole('button', { name: 'Identity, Roles & Licensing' })).toHaveCount(0)
  })
})
