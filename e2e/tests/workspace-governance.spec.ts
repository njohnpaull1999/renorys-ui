import { expect, test, type Page } from '@playwright/test'

/**
 * Workspace Governance additions of 5 December: the live Certifications page,
 * the request expiry and certification interval settings, Module Readiness, and
 * name clashes found before approval. Both themes. Changes nothing.
 */

const GOV = 'gov.admin@cloudaventa.onmicrosoft.com'
const OWNER = 'eleanor.vance@cloudaventa.onmicrosoft.com' // owns workspaces, not an administrator

async function openAs(page: Page, upn: string, theme: 'modern' | 'classic', view: string) {
  await page.addInitScript((t) => localStorage.setItem('polaris-ui-theme', t), theme)
  await page.route('**/api/v1/**', (route) =>
    route.continue({ headers: { ...route.request().headers(), 'x-polaris-user': upn } }),
  )
  await page.goto(`/?view=${view}`)
}

test.describe('workspace governance', () => {
  test.skip(!!process.env.PRODUCTION, 'local demo identities only')

  for (const theme of ['modern', 'classic'] as const) {
    test(`${theme}: certifications are live, with state, history and a review`, async ({ page }) => {
      await openAs(page, GOV, theme, 'certifications')
      const cert = page.getByTestId('certifications-page')
      await expect(cert).toBeVisible()
      await expect(cert.getByTestId('certification-intervals')).toContainText('12 months (Internal)')
      await cert.getByRole('tab', { name: /^All/ }).click()
      const row = cert.getByTestId('certification-row').first()
      await expect(row).toBeVisible()
      await row.getByRole('button', { name: 'Details' }).click()
      await expect(cert.getByText('What the review covers')).toBeVisible()
      // Approved correction R5: a governance administrator has oversight of every certification
      // but certifies only where they are a Business Owner or reviewer (they own none here).
      await expect(row.getByTestId('oversight')).toBeVisible()
      await expect(cert.getByTestId('certify')).toHaveCount(0)
      await expect(page.getByText(/preview|illustrative/i)).toHaveCount(0)
    })

    test(`${theme}: classification column, filter and sorting; never-certified is not "Certified"`, async ({ page, request }) => {
      const API = process.env.API_URL ?? 'http://localhost:8000'
      const data = (await (await request.get(`${API}/api/v1/governance/certifications`, { headers: { 'x-polaris-user': GOV } })).json()) as {
        intervalMonths: Record<string, number>
      }
      await openAs(page, GOV, theme, 'certifications')
      const cert = page.getByTestId('certifications-page')
      await cert.getByRole('tab', { name: /^All/ }).click()
      const rows = cert.getByTestId('certification-row')
      await expect(rows.first()).toBeVisible()

      // Each row: the classification badge, and beneath it the frequency from the Service Administrator settings.
      const count = await rows.count()
      for (let i = 0; i < Math.min(count, 10); i++) {
        const cell = rows.nth(i).getByTestId('certification-classification')
        const text = (await cell.innerText()).trim()
        const sensitivity = Object.keys(data.intervalMonths).sort((a, b) => b.length - a.length).find((k) => text.startsWith(k))
        expect(sensitivity, text).toBeTruthy()
        const months = data.intervalMonths[sensitivity!]
        await expect(cell.getByTestId('certification-frequency')).toHaveText(`Every ${months} month${months === 1 ? '' : 's'}`)
      }

      // Never certified ("Never") is never labelled "Certified".
      // Columns: Workspace, Classification, State, Due, Owners, Last certified.
      for (let i = 0; i < count; i++) {
        const last = (await rows.nth(i).locator('td:nth-child(6)').innerText()).trim()
        const state = (await rows.nth(i).locator('td:nth-child(3)').innerText()).trim()
        if (last === 'Never') expect(state).not.toBe('Certified')
      }

      // Sorting by classification: least to most restricted.
      const order = ['Internal', 'Confidential', 'External Limited', 'Strictly Confidential']
      const ranks = async () =>
        (await rows.getByTestId('certification-classification').allInnerTexts()).map((t) =>
          order.indexOf(order.slice().sort((a, b) => b.length - a.length).find((o) => t.trim().startsWith(o))!),
        )
      await cert.getByTestId('certifications-sort-classification').click()
      const asc = await ranks()
      expect(asc).toEqual([...asc].sort((a, b) => a - b))
      await cert.getByTestId('certifications-sort-classification').click()
      const descending = await ranks()
      expect(descending).toEqual([...descending].sort((a, b) => b - a))

      // Sorting by the next certification date: actual days, nearest first.
      await cert.getByTestId('certifications-sort-due').click()
      const days = (await rows.locator('td:nth-child(4)').allInnerTexts())
        .map((t) => (/in (\d+) day/.exec(t) ? Number(/in (\d+) day/.exec(t)![1]) : /(\d+) days? overdue/.exec(t) ? -Number(/(\d+) days? overdue/.exec(t)![1]) : null))
        .filter((d): d is number => d != null)
      expect(days).toEqual([...days].sort((a, b) => a - b))

      // The Classification filter.
      await cert.getByTestId('certifications-classification').selectOption('Confidential')
      const shown = await rows.getByTestId('certification-classification').allInnerTexts()
      expect(shown.length).toBeGreaterThan(0)
      for (const t of shown) expect(t.trim().startsWith('Confidential')).toBeTruthy()
    })

    test(`${theme}: a Business Owner's Review & Renew opens the full renewal (no sign-off here)`, async ({ page }) => {
      await openAs(page, OWNER, theme, 'certifications')
      const cert = page.getByTestId('certifications-page')
      await cert.getByRole('tab', { name: /^All/ }).click()
      const row = cert.getByTestId('certification-row').filter({ has: page.getByTestId('certify') }).first()
      await expect(row).toBeVisible()
      await expect(cert.getByTestId('oversight')).toHaveCount(0)
      await expect(row.getByTestId('certify')).toHaveText(/Review & Renew/)
      await row.getByTestId('certify').click()
      await expect(page.getByRole('dialog')).toHaveCount(0)
      await expect(page.getByTestId('workspace-renewal')).toBeVisible()
    })

    test(`${theme}: settings carry request expiry; certification intervals only in Workspace renewal`, async ({ page }) => {
      await openAs(page, GOV, theme, 'settings&section=access-requests')
      await expect(page.getByTestId('setting-access-request-expiry')).toBeVisible()
      // The duplicate "Certify … every" editor is gone (S3): the interval is the renewal schedule.
      await expect(page.getByTestId('setting-certification-strictly-confidential')).toHaveCount(0)
      await page.getByTestId('settings-nav-workspace-renewal').click()
      await expect(page.getByTestId('lifecycle-policy-workspace').getByTestId('policy-sconf')).toBeVisible()
    })

    test(`${theme}: a Service Administrator chooses how guest access domains are restricted`, async ({ page }) => {
      await openAs(page, GOV, theme, 'settings&section=guest-access')
      const choice = page.getByTestId('setting-guest-domain-policy')
      const before = await choice.inputValue()
      await expect(choice.locator('option')).toHaveText(['Use Microsoft 365 tenant policies', 'Restrict to approved domains'])
      const other = before === 'tenant' ? 'approved' : 'tenant'
      await choice.selectOption(other)
      await page.getByTestId('section-save').click()
      await expect(page.getByTestId('section-save-bar').getByRole('status')).toContainText('Saved')
      await page.reload()
      await expect(page.getByTestId('setting-guest-domain-policy')).toHaveValue(other)   // saved
      await page.getByTestId('setting-guest-domain-policy').selectOption(before)        // put back
      await page.getByTestId('section-save').click()
      await expect(page.getByTestId('section-save-bar').getByRole('status')).toContainText('Saved')
    })
  }

  test('module readiness separates the RENORYS licence from Microsoft prerequisites', async ({ page }) => {
    await openAs(page, GOV, 'modern', 'licensing')
    await page.getByRole('tab', { name: 'Licences & Consumption' }).click()
    await page.getByRole('tab', { name: 'Module Readiness' }).click()
    const ready = page.getByTestId('module-readiness')
    await expect(ready).toContainText('Workspaces')
    await expect(ready).toContainText('Information Barriers')
    await expect(ready.getByText('Not available from Microsoft').first()).toBeVisible()
  })

  test('a name already in use is reported before the request is submitted', async ({ request }) => {
    const headers = { 'x-polaris-user': GOV }
    const workspaces = await (await request.get('http://localhost:8000/api/v1/workspaces', { headers })).json()
    const taken = workspaces.find((w: { siteUrl: string | null }) => w.siteUrl)
    test.skip(!taken, 'no workspace with a site in this database')
    const preview = await request.post('http://localhost:8000/api/v1/workspaces/preview', {
      headers,
      data: { workspaceType: taken.type, divisionCode: taken.divisionCode, name: taken.name, sensitivity: taken.sensitivity },
    })
    const body = await preview.json()
    if (body.complete && body.siteUrl?.toLowerCase() === taken.siteUrl.toLowerCase()) {
      expect(body.conflicts.length).toBeGreaterThan(0)
    }
  })
})
