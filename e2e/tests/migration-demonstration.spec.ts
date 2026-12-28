import { expect, test, type Page } from '@playwright/test'

/**
 * Migration Demonstration Mode (Administration → Settings, Migrations, Migration History).
 * Needs an API designated for testing and demonstration (TESTING_DEMO_ENVIRONMENT=true); skipped otherwise.
 * Nothing here reaches a file share, SharePoint or the migration engine: the engine is simulated.
 */
const API = process.env.API_URL ?? 'http://localhost:8000'
const GOV = 'gov.admin@cloudaventa.onmicrosoft.com'
const headers = (upn: string) => ({ 'x-polaris-user': upn })
const reason = 'End-to-end check of the migration demonstration.'

type Job = { id: string; displayName: string; status: string; filesTotal?: number }

async function as(page: Page, upn: string, theme: 'modern' | 'classic') {
  await page.addInitScript((t) => localStorage.setItem('polaris-ui-theme', t), theme)
  await page.route('**/api/v1/**', (route) => route.continue({ headers: { ...route.request().headers(), ...headers(upn) } }))
}

test.describe.serial('Migration Demonstration Mode', () => {
  test.beforeEach(async ({ request }) => {
    const r = await request.get(`${API}/api/v1/governance/migration-mode`, { headers: headers(GOV) })
    test.skip(!r.ok() || !((await r.json()) as { demoAllowed: boolean }).demoAllowed, 'Not a testing or demonstration environment.')
  })
  test.afterAll(async ({ request }) => {
    await request.post(`${API}/api/v1/governance/migration-mode/reset-demonstration`, { headers: headers(GOV), data: { reason } })
    await request.put(`${API}/api/v1/governance/migration-mode`, { headers: headers(GOV), data: { mode: 'disabled', reason } })
  })

  for (const theme of ['modern', 'classic'] as const) {
    test(`${theme}: an administrator chooses Demonstration Mode; SharePoint and file-share migrations run, simulated`, async ({
      page,
    }) => {
      test.setTimeout(300_000)
      await page.request.post(`${API}/api/v1/governance/migration-mode/reset-demonstration`, { headers: headers(GOV), data: { reason } })
      await page.request.put(`${API}/api/v1/governance/migration-mode`, { headers: headers(GOV), data: { mode: 'disabled', reason } })

      // The Service Administrator chooses Demonstration Mode in Settings, with a reason.
      await as(page, GOV, theme)
      await page.goto('/?view=settings&section=archive-migration')
      const mode = page.getByTestId('setting-migration-mode')
      await expect(mode).toBeVisible({ timeout: 60_000 })
      await expect(mode).toHaveValue('disabled')
      await expect(mode.locator('option[value="live"]')).toHaveCount(0) // no engine here
      await mode.selectOption('demo')
      await page.getByLabel('Reason for changing the modes').fill(reason)
      await page.getByTestId('section-save').click()
      await expect(page.getByText('Saved: Migration mode')).toBeVisible({ timeout: 45_000 })
      await expect(page.getByTestId('migration-demo-reset')).toBeVisible()
      // The archive row is still there, unchanged.
      await expect(page.getByTestId('setting-archive-mode')).toBeVisible()

      // A SharePoint migration from the real form, with the outcome picker.
      const all = (await (await page.request.get(`${API}/api/v1/workspaces`, { headers: headers(GOV) })).json()) as
        | { items?: { siteUrl?: string; displayName: string; id: string }[] }
        | { siteUrl?: string; displayName: string; id: string }[]
      const workspaces = Array.isArray(all) ? all : (all.items ?? [])
      const target = workspaces.find((w) => w.siteUrl)
      test.skip(!target, 'No workspace with a site to migrate into.')
      const displayName = `Demo SharePoint ${theme} ${Date.now()}`
      await page.goto('/?view=migrations')
      await expect(page.getByTestId('migration-demonstration-banner')).toBeVisible({ timeout: 60_000 })
      await page.getByTestId('migration-type-sharepoint').click()
      const form = page.getByRole('form', { name: 'New migration' })
      await form.locator('input[name="displayName"]').fill(displayName)
      await form.locator('input[name="sourceSiteUrl"]').fill('https://contoso.sharepoint.com/sites/LegacyProjects')
      await form.locator('input[name="destinationSiteUrl"]').fill(target!.siteUrl!)
      await expect(form.getByTestId('destination-workspace')).toContainText(target!.displayName)
      const outcome = page.getByTestId('migration-demo-outcome')
      await expect(outcome.locator('option[value="blocked"]')).toHaveCount(0) // file shares only
      await outcome.selectOption('success')
      await form.getByRole('button', { name: 'Start migration' }).click()

      // Migration history: labelled Simulated, moving through the stages to Succeeded.
      await expect(page.getByTestId('migration-started')).toContainText(displayName, { timeout: 30_000 })
      await expect(page.getByTestId('migration-demonstration-banner')).toBeVisible()
      const row = page.getByTestId('migration-row').filter({ hasText: displayName })
      await expect(row.getByTestId('migration-simulated-badge')).toBeVisible()
      await expect(row.getByTestId('migration-status')).toHaveAttribute('data-status', 'Succeeded', { timeout: 150_000 })

      // A file-share migration whose plan needs a second person's approval (started through the API).
      const fs = await page.request.post(`${API}/api/v1/migrations/file-share`, {
        headers: headers(GOV),
        data: {
          displayName: `Demo file share ${theme} ${Date.now()}`,
          source: { account: 'renorysdemofiles', share: 'finance', path: '' },
          destination: { account: 'renorysdemofiles', share: 'projects', path: 'from-finance' },
          conflictBehavior: 'skip',
          dryRun: false,
          requireApproval: true,
          demoOutcome: 'approval',
        },
      })
      expect(fs.ok(), await fs.text()).toBeTruthy()
      const job = (await fs.json()) as Job
      await expect
        .poll(
          async () =>
            ((await (await page.request.get(`${API}/api/v1/migrations/${job.id}`, { headers: headers(GOV) })).json()) as Job)
              .status,
          { timeout: 60_000, intervals: [2_000] },
        )
        .toBe('AwaitingApproval')

      // Real migration history is untouched: switching to Disabled shows none of the simulated jobs.
      await page.request.put(`${API}/api/v1/governance/migration-mode`, { headers: headers(GOV), data: { mode: 'disabled', reason } })
      const real = await page.request.get(`${API}/api/v1/migrations`, { headers: headers(GOV) })
      if (real.ok()) expect(await real.text()).not.toContain(displayName)
      await page.request.put(`${API}/api/v1/governance/migration-mode`, { headers: headers(GOV), data: { mode: 'demo', reason } })

      // Reset: the simulated records go.
      await page.goto('/?view=settings&section=archive-migration')
      await page.getByTestId('migration-demo-reset').click()
      await page.getByLabel('Reason for resetting the migration demonstration').fill(reason)
      await page.getByTestId('migration-demo-reset-confirm').click()
      await expect(page.getByText(/Demonstration reset: \d+ simulated record/)).toBeVisible({ timeout: 30_000 })
      const after = await page.request.get(`${API}/api/v1/migrations`, { headers: headers(GOV) })
      expect(await after.text()).not.toContain(displayName)
    })
  }
})
