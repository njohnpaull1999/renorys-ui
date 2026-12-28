import { expect, test, type Page } from '@playwright/test'

/**
 * Blob Archive Demonstration Mode (Administration → Settings, Archive & Restore → Blob Archive).
 * Needs an API designated for testing and demonstration (TESTING_DEMO_ENVIRONMENT=true); skipped otherwise.
 * SharePoint is only read (to list the files); nothing is written to SharePoint or Azure storage.
 */
const API = process.env.API_URL ?? 'http://localhost:8000'
const GOV = 'gov.admin@cloudaventa.onmicrosoft.com'
const headers = (upn: string) => ({ 'x-polaris-user': upn })
const reason = 'End-to-end check of the Blob Archive demonstration.'
const SITE = process.env.BLOB_DEMO_SITE ?? 'https://cloudaventa.sharepoint.com/sites/finance-demo'
const PATH = process.env.BLOB_DEMO_PATH ?? 'Finance/2023'

async function as(page: Page, upn: string, theme: 'modern' | 'classic') {
  await page.addInitScript((t) => localStorage.setItem('polaris-ui-theme', t), theme)
  await page.route('**/api/v1/**', (route) => route.continue({ headers: { ...route.request().headers(), ...headers(upn) } }))
}

test.describe.serial('Blob Archive Demonstration Mode', () => {
  test.beforeEach(async ({ request }) => {
    const r = await request.get(`${API}/api/v1/governance/blob-archive-mode`, { headers: headers(GOV) })
    test.skip(!r.ok() || !((await r.json()) as { demoAllowed: boolean }).demoAllowed, 'Not a testing or demonstration environment.')
  })
  test.afterAll(async ({ request }) => {
    await request.post(`${API}/api/v1/governance/blob-archive-mode/reset-demonstration`, { headers: headers(GOV), data: { reason } })
    const view = (await (await request.get(`${API}/api/v1/governance/blob-archive-mode`, { headers: headers(GOV) })).json()) as {
      available: string[]
    }
    const back = view.available.includes('live') ? 'live' : 'disabled'
    await request.put(`${API}/api/v1/governance/blob-archive-mode`, { headers: headers(GOV), data: { mode: back, reason } })
  })

  for (const theme of ['modern', 'classic'] as const) {
    test(`${theme}: an administrator chooses Demonstration Mode; files are archived and rehydrated, simulated`, async ({ page }) => {
      test.setTimeout(240_000)
      await page.request.post(`${API}/api/v1/governance/blob-archive-mode/reset-demonstration`, { headers: headers(GOV), data: { reason } })
      await page.request.put(`${API}/api/v1/governance/blob-archive-mode`, { headers: headers(GOV), data: { mode: 'disabled', reason } })

      // Settings: choose Demonstration Mode, with a reason.
      await as(page, GOV, theme)
      await page.goto('/?view=settings&section=archive-migration')
      const mode = page.getByTestId('setting-blob-archive-mode')
      await expect(mode).toBeVisible({ timeout: 60_000 })
      await expect(mode).toHaveValue('disabled')
      await mode.selectOption('demo')
      await page.getByLabel('Reason for changing the modes').fill(reason)
      await page.getByTestId('section-save').click()
      await expect(page.getByText('Saved: Blob Archive mode')).toBeVisible({ timeout: 45_000 })
      await expect(page.getByTestId('blob-archive-demo-reset')).toBeVisible()
      // The other two modes are still there.
      await expect(page.getByTestId('setting-archive-mode')).toBeVisible()
      await expect(page.getByTestId('setting-migration-mode')).toBeVisible()

      // Archive & Restore → Blob Archive → Archive files, through the real form.
      await page.goto('/?view=archive-restore')
      await page.getByTestId('blob-archive-files').getByRole('button').click()
      await expect(page.getByTestId('blob-demo-note')).toBeVisible({ timeout: 30_000 })
      await page.getByTestId('blob-site-url').fill(SITE)
      await page.getByTestId('blob-connect').click()
      const library = page.getByTestId('blob-library')
      await expect(library).toBeEnabled({ timeout: 30_000 })
      await library.selectOption({ label: 'Documents' })
      await page.getByTestId('blob-path').fill(PATH)
      await expect(page.getByTestId('blob-account')).toHaveValue('renorysdemoarchive')
      await page.getByTestId('blob-archive-submit').click()
      const job = page.getByTestId('blob-archive-job')
      await expect(job.getByTestId('blob-simulated-badge')).toBeVisible({ timeout: 30_000 })
      await expect(job).toContainText(/\d+ of \d+ file\(s\) archived/, { timeout: 90_000 })
      await expect(job).not.toContainText('failed')

      // Archived files: labelled Simulated; rehydrate one.
      await job.getByRole('button', { name: 'See archived files' }).click()
      const list = page.getByTestId('blob-archived-files')
      const first = list.locator('tbody tr').first()
      await expect(first).toContainText('Archived (simulated)', { timeout: 30_000 })
      await expect(first.getByTestId('blob-simulated-badge')).toBeVisible()
      await first.getByRole('button', { name: 'Rehydrate' }).click()
      const hold = page.getByTestId('blob-permissions-hold')
      // A site RENORYS doesn't govern: the real permissions hold applies, and the administrator releases it.
      if (await hold.waitFor({ timeout: 10_000 }).then(() => true, () => false)) {
        await hold.getByRole('button').click()
      }
      await expect(list.locator('tbody tr', { hasText: 'Rehydrated' }).first()).toBeVisible({ timeout: 30_000 })

      // Every step is in the audit log as simulated; no real Blob Archive history was made.
      await page.request.put(`${API}/api/v1/governance/blob-archive-mode`, { headers: headers(GOV), data: { mode: 'disabled', reason } })
      const real = await page.request.get(`${API}/api/v1/blob-archive/jobs`, { headers: headers(GOV) })
      expect(((await real.json()) as { simulated?: boolean }[]).some((j) => j.simulated)).toBeFalsy()
      await page.request.put(`${API}/api/v1/governance/blob-archive-mode`, { headers: headers(GOV), data: { mode: 'demo', reason } })

      // Reset from Settings.
      await page.goto('/?view=settings&section=archive-migration')
      await page.getByTestId('blob-archive-demo-reset').click()
      await page.getByLabel('Reason for resetting the Blob Archive demonstration').fill(reason)
      await page.getByTestId('blob-archive-demo-reset-confirm').click()
      await expect(page.getByText(/Demonstration reset: \d+ simulated record/)).toBeVisible({ timeout: 30_000 })
      const after = await page.request.get(`${API}/api/v1/blob-archive/files`, { headers: headers(GOV) })
      expect(await after.json()).toHaveLength(0)
    })
  }
})
