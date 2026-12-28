import { expect, test, type Page } from '@playwright/test'

/**
 * Divisions come from Taxonomy, with mandatory unique short codes (UAT, 28 Dec 2026: the Create
 * Workspace wizard offered RBN from a hard-coded list while Taxonomy had it deprecated).
 * The UAT validation steps, against the local API: add a division with a unique code, see it offered
 * for new workspaces, deprecate it (no longer offered, refused by the API), reactivate it (offered
 * again), and the explicit row actions, in all four themes.
 */
const API = process.env.API_URL ?? 'http://localhost:8000'
const GOV = 'gov.admin@cloudaventa.onmicrosoft.com' // Service Administrator
const THEMES = ['classic', 'modern', 'signature-light', 'signature-dark'] as const
const SHOTS = 'test-results/taxonomy-divisions'
// The local API can take many seconds per call while a page loads (243 workspaces in the e2e database).
const ui = expect.configure({ timeout: 30_000 })

async function as(page: Page, theme: string) {
  await page.addInitScript((t) => localStorage.setItem('polaris-ui-theme', t), theme)
  await page.route('**/api/v1/**', (route) =>
    route.continue({ headers: { ...route.request().headers(), 'x-polaris-user': GOV } }),
  )
}

async function offered(page: Page): Promise<string[]> {
  const res = await page.request.get(`${API}/api/v1/divisions`, { headers: { 'x-polaris-user': GOV } })
  expect(res.ok()).toBeTruthy()
  return ((await res.json()) as { code: string }[]).map((d) => d.code)
}

async function policyPasses(page: Page, code: string): Promise<boolean> {
  const res = await page.request.post(`${API}/api/v1/workspaces/policy-check`, {
    headers: { 'x-polaris-user': GOV },
    data: {
      workspaceType: 'SharePoint Site', name: 'Taxonomy Check', divisionCode: code, sensitivity: 'Internal',
      primaryOwner: 'eleanor.vance@cloudaventa.onmicrosoft.com', secondaryOwner: 'amara.okafor@cloudaventa.onmicrosoft.com',
      personalData: 'No', aiReady: false, fileArchiving: true,
    },
  })
  expect(res.ok(), await res.text()).toBeTruthy()
  const body = (await res.json()) as { findings: { ruleId: string; passed: boolean }[] }
  return body.findings.find((f) => f.ruleId === 'division-valid')!.passed
}

async function openDivisions(page: Page) {
  await page.goto('/?view=taxonomy')
  await page.getByRole('tab', { name: 'Division' }).click()
  const set = page.getByTestId('termset-division')
  await expect(set.getByTestId('term-table')).toBeVisible({ timeout: 60_000 })
  return set
}

const rowOf = (set: ReturnType<Page['getByTestId']>, name: string) =>
  set.getByTestId('term-row').filter({ hasText: name }).first()

test.describe('Taxonomy divisions', () => {
  test('UAT validation: add, offered, deprecate, refused, reactivate, delete permanently', async ({ page }) => {
    test.setTimeout(300_000)
    const n = String(Date.now() % 100000).padStart(5, '0')
    const code = `T${n}`
    const name = `Test Division ${n}`
    await as(page, 'modern')
    const set = await openDivisions(page)

    // 1. Add a division with a unique short code: typed in lower case, stored upper case.
    await set.getByTestId('term-add-open').click()
    const form = set.getByTestId('term-form')
    await form.getByLabel('Division name').fill(name)
    await form.getByLabel('Division short code').fill(code.toLowerCase())
    await ui(form.getByLabel('Division short code')).toHaveValue(code)
    await form.getByLabel('Division description').fill('Created by the taxonomy e2e test')
    await form.getByTestId('term-submit').click()
    const row = rowOf(set, name)
    await ui(row.getByTestId('term-code-cell')).toHaveText(code)
    await ui(row).toContainText('Active')

    // 2. Offered for new workspaces at once (what Create Workspace reads), and accepted by the API.
    expect(await offered(page)).toContain(code)
    expect(await policyPasses(page, code)).toBe(true)

    // 3. Deprecate: no longer offered, and the API refuses it for new workspaces.
    await row.getByRole('button', { name: `Actions for ${name}` }).click()
    await page.getByRole('menuitem', { name: /^Deprecate/ }).click()
    await ui(row).toHaveAttribute('data-deprecated', 'true')
    expect(await offered(page)).not.toContain(code)
    expect(await policyPasses(page, code)).toBe(false)

    // A new division with the deprecated one's code is a conflict that offers Reactivate.
    await set.getByTestId('term-add-open').click()
    await form.getByLabel('Division name').fill(`${name} again`)
    await form.getByLabel('Division short code').fill(code)
    await form.getByTestId('term-submit').click()
    await ui(set.getByTestId('term-error')).toContainText(`short code ${code} is taken`)
    // 5. Reactivate (from the suggestion): offered again.
    await set.getByTestId('term-reactivate-suggested').click()
    await ui(row).toHaveAttribute('data-deprecated', 'false')
    expect(await offered(page)).toContain(code)
    expect(await policyPasses(page, code)).toBe(true)

    // Delete permanently: only once deprecated, and only when nothing uses it.
    await row.getByRole('button', { name: `Actions for ${name}` }).click()
    await ui(page.getByRole('menuitem', { name: /^Delete permanently/ })).toHaveAttribute('aria-disabled', 'true')
    await page.getByRole('menuitem', { name: /^Deprecate/ }).click()
    await ui(row).toHaveAttribute('data-deprecated', 'true')
    await row.getByRole('button', { name: `Actions for ${name}` }).click()
    await page.getByRole('menuitem', { name: /^Delete permanently/ }).click()
    await set.getByTestId('term-delete-now').click()
    await ui(set.getByTestId('term-row').filter({ hasText: name })).toHaveCount(0)
    expect(await offered(page)).not.toContain(code)
  })

  test('a division existing workspaces use cannot be deleted, only deprecated', async ({ page }) => {
    await as(page, 'modern')
    const set = await openDivisions(page)
    const it = rowOf(set, 'Information Technology')
    await ui(it.getByTestId('term-code-cell')).toHaveText('IT')
    await it.getByRole('button', { name: 'Actions for Information Technology' }).click()
    // Active: delete is unavailable until deprecated.
    await ui(page.getByRole('menuitem', { name: /^Delete permanently/ })).toHaveAttribute('aria-disabled', 'true')
    await page.keyboard.press('Escape')
  })

  for (const theme of THEMES) {
    test(`Division table and row actions (${theme})`, async ({ page }) => {
      await as(page, theme)
      const set = await openDivisions(page)
      await ui(set.getByRole('columnheader', { name: 'Code' })).toBeVisible()
      await ui(set.getByTestId('termset-counts')).toContainText(/\d+ active · \d+ deprecated/)
      await set.getByTestId('term-table').screenshot({ path: `${SHOTS}/${theme}-division-table.png` })
      const first = set.getByTestId('term-row').first()
      await first.getByRole('button', { name: /^Actions for / }).click()
      for (const item of [/^Edit/, /^(Deprecate|Reactivate)/, /^Delete permanently/]) {
        await ui(page.getByRole('menuitem', { name: item })).toBeVisible()
      }
      await page.screenshot({ path: `${SHOTS}/${theme}-row-menu.png` })
      await page.keyboard.press('Escape')
      await set.getByTestId('term-add-open').click()
      await set.getByTestId('term-form').screenshot({ path: `${SHOTS}/${theme}-add-division.png` })
    })
  }
})
