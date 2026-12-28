import { expect, test, type Page } from '@playwright/test'

/**
 * Microsoft 365 Archive Demonstration Mode (Administration → Settings, Archive & Restore).
 * Needs an API designated for testing and demonstration (TESTING_DEMO_ENVIRONMENT=true); skipped otherwise.
 * Nothing here reaches Microsoft 365: archive, restore and file archive are simulated.
 */
const API = process.env.API_URL ?? 'http://localhost:8000'
const GOV = 'gov.admin@cloudaventa.onmicrosoft.com'
const ELEANOR = 'eleanor.vance@cloudaventa.onmicrosoft.com'
const JAMES = 'james.whitfield@cloudaventa.onmicrosoft.com'
const headers = (upn: string) => ({ 'x-polaris-user': upn })
const reason = 'End-to-end check of the archive demonstration.'

async function as(page: Page, upn: string, theme: 'modern' | 'classic') {
  await page.addInitScript((t) => localStorage.setItem('polaris-ui-theme', t), theme)
  await page.route('**/api/v1/**', (route) => route.continue({ headers: { ...route.request().headers(), ...headers(upn) } }))
}

test.describe.serial('Microsoft 365 Archive Demonstration Mode', () => {
  test.beforeEach(async ({ request }) => {
    const r = await request.get(`${API}/api/v1/governance/m365-archive-mode`, { headers: headers(GOV) })
    test.skip(!r.ok() || !((await r.json()) as { demoAllowed: boolean }).demoAllowed, 'Not a testing or demonstration environment.')
  })
  test.afterAll(async ({ request }) => {
    await request.post(`${API}/api/v1/governance/m365-archive-mode/reset-demonstration`, { headers: headers(GOV), data: { reason } })
    await request.put(`${API}/api/v1/governance/m365-archive-mode`, { headers: headers(GOV), data: { mode: 'disabled', reason } })
  })

  for (const theme of ['modern', 'classic'] as const) {
    test(`${theme}: an administrator chooses Demonstration Mode; a site is archived and reactivated, simulated`, async ({
      page,
      browser,
    }) => {
      test.setTimeout(240_000)
      // Start clean.
      await page.request.post(`${API}/api/v1/governance/m365-archive-mode/reset-demonstration`, {
        headers: headers(GOV),
        data: { reason },
      })
      await page.request.put(`${API}/api/v1/governance/m365-archive-mode`, {
        headers: headers(GOV),
        data: { mode: 'disabled', reason },
      })

      // The Service Administrator chooses Demonstration Mode in Settings, with a reason.
      await as(page, GOV, theme)
      await page.goto('/?view=settings&section=archive-migration')
      const mode = page.getByTestId('setting-archive-mode')
      await expect(mode).toBeVisible({ timeout: 60_000 })
      await expect(mode).toHaveValue('disabled')
      await expect(mode.locator('option[value="live"]')).toHaveCount(0) // live archiving isn't allowed here (3A)
      await mode.selectOption('demo')
      await page.getByLabel('Reason for changing the modes').fill(reason)
      await page.getByTestId('section-save').click()
      await expect(page.getByText('Saved: Microsoft 365 Archive mode')).toBeVisible({ timeout: 45_000 })
      await expect(page.getByTestId('archive-demo-reset')).toBeVisible()

      // An owner archives one of their sites on Archive & Restore.
      const ctx = await browser.newContext()
      const owner = await ctx.newPage()
      await as(owner, ELEANOR, theme)
      await owner.goto('/?view=archive-restore')
      await expect(owner.getByTestId('m365-archive-site')).toBeVisible({ timeout: 60_000 })
      // No page banner in Demonstration Mode (product owner, 23 Dec); items and dialogs say "Simulated".
      await expect(owner.getByTestId('archive-demonstration-banner')).toHaveCount(0)
      await owner.getByTestId('m365-archive-site').getByRole('button').click()
      const picker = owner.getByTestId('site-archive-picker')
      await expect(picker).toBeVisible({ timeout: 30_000 })
      const choice = await picker.locator('option:not([value=""])').first()
      const workspaceId = (await choice.getAttribute('value')) as string
      const workspaceName = ((await choice.textContent()) ?? '').replace(/ — suggested \(inactive\)$/, '').trim()
      await picker.selectOption(workspaceId)
      await owner.getByRole('button', { name: 'Archive site…' }).click()
      const dialog = owner.getByTestId('archive-dialog')
      await expect(dialog.getByTestId('archive-dialog-simulated')).toBeVisible({ timeout: 30_000 })
      await dialog.getByRole('button', { name: 'Archive workspace' }).click()
      await expect(owner.getByText(`${workspaceName} is being archived`)).toBeVisible({ timeout: 30_000 })

      // The real workspace is untouched (decision 1A).
      const real = await owner.request.get(`${API}/api/v1/workspaces/${workspaceId}`, { headers: headers(ELEANOR) })
      expect(((await real.json()) as { archive?: { state: string } | null }).archive?.state ?? 'Active').toBe('Active')

      // Archived items: Simulated, with a size column, moving from Archiving to Recently archived.
      await owner.goto('/?view=archive-restore')
      await expect(owner.getByTestId('m365-archive-site')).toBeVisible({ timeout: 60_000 })
      if (theme === 'modern') await owner.getByRole('button', { name: 'Archived items' }).first().click()
      else await owner.getByTestId('m365-archived-items').getByRole('button').click()
      const list = owner.getByTestId('archived-items')
      const row = list.locator('tr', { hasText: workspaceName })
      await expect(row).toContainText('Simulated', { timeout: 30_000 })
      await expect(list).toContainText('Size (simulated)')
      await expect(row).toContainText('Recently archived', { timeout: 90_000 })

      // Reactivate: Reactivating, and a restore job appears.
      await row.getByRole('button', { name: 'Reactivate' }).click()
      const again = owner.getByTestId('archive-dialog')
      await expect(again.getByTestId('archive-dialog-simulated')).toBeVisible({ timeout: 30_000 })
      await again.getByRole('button', { name: 'Reactivate' }).click()
      await expect(again).toHaveCount(0, { timeout: 30_000 })
      const restores = await owner.request.get(`${API}/api/v1/site-restores`, { headers: headers(ELEANOR) })
      const jobs = (await restores.json()) as { workspaceId: string }[]
      expect(jobs.some((j) => j.workspaceId === workspaceId)).toBeTruthy()

      // Every step is in the audit log as simulated.
      const audit = await page.request.get(`${API}/api/v1/audit?correlationId=${workspaceId}`, { headers: headers(GOV) })
      if (audit.ok()) {
        const text = await audit.text()
        expect(text).toContain('simulated: ')
      }
      await ctx.close()

      // Reset: the simulation records go; nothing else changes.
      await page.getByTestId('archive-demo-reset').click()
      await page.getByLabel('Reason for resetting the archive demonstration').fill(reason)
      await page.getByTestId('archive-demo-reset-confirm').click()
      await expect(page.getByText(/Demonstration reset: \d+ simulated record/)).toBeVisible({ timeout: 30_000 })
      const inv = await page.request.get(`${API}/api/v1/archive-demonstration/inventory`, { headers: headers(GOV) })
      expect(((await inv.json()) as { sites: unknown[] }).sites).toHaveLength(0)
    })
  }

  for (const theme of ['modern', 'classic'] as const) {
    test(`${theme}: files archived once (a double click starts one job), labelled Simulated, then View archived files`, async ({
      page,
      request,
    }) => {
      test.setTimeout(180_000)
      await request.put(`${API}/api/v1/governance/m365-archive-mode`, { headers: headers(GOV), data: { mode: 'demo', reason } })
      await request.post(`${API}/api/v1/governance/m365-archive-mode/reset-demonstration`, { headers: headers(GOV), data: { reason } })
      let created = 0
      page.on('request', (r) => {
        if (r.method() === 'POST' && /\/file-archive\/jobs$/.test(r.url())) created += 1
      })
      await as(page, ELEANOR, theme)
      await page.goto('/?view=archive-restore')
      await expect(page.getByTestId('m365-archive-files')).toBeVisible({ timeout: 60_000 })
      await page.getByTestId('m365-archive-files').getByRole('button').click()
      const pick = page.getByTestId('file-archive-workspace')
      await expect(pick).toBeVisible({ timeout: 30_000 })
      const choice = pick.locator('option:not([value=""])').first()
      const workspaceId = (await choice.getAttribute('value')) as string
      const workspaceName = ((await choice.textContent()) ?? '').trim()
      await pick.selectOption(workspaceId)
      await page.getByTestId('file-archive-mode-selection').click()
      // The mock library's Projects folder has files that can be archived (Archive's are archived already).
      const box = page.getByTestId('folder-browser').getByRole('checkbox', { name: 'Select Projects' })
      await expect(box).toBeVisible({ timeout: 30_000 })
      await box.click()
      await expect(page.getByTestId('file-archive-simulated')).toContainText('Simulated: Demonstration Mode')

      // A double click sends one job.
      await page.getByTestId('file-archive-start').dblclick()
      const job = page.getByTestId('file-archive-job')
      await expect(job).toBeVisible({ timeout: 30_000 })
      await expect(job.getByTestId('file-archive-job-simulated')).toBeVisible()
      await expect(job).toContainText('Completed', { timeout: 90_000 })
      expect(created).toBe(1)

      // View archived files: Archived items, on this workspace, each file labelled Simulated.
      await page.getByTestId('file-archive-view-archived').click()
      const list = page.getByTestId('archived-files')
      await expect(list.getByTestId('archived-files-workspace')).toHaveValue(workspaceId)
      await expect(list.getByTestId('archived-files-simulated')).toBeVisible()
      await expect(list.locator('tbody tr').first()).toContainText('Simulated', { timeout: 30_000 })

      // The workspace stays chosen across sections.
      if (theme === 'modern') {
        await page.getByRole('button', { name: 'Restore jobs' }).first().click()
        await expect(page.getByTestId('restore-jobs-simulated')).toBeVisible({ timeout: 30_000 })
        await page.getByRole('button', { name: 'Archived items' }).first().click()
      } else {
        // Back to the overview with the section's own back button, then Archived items again.
        await page.getByRole('region', { name: 'Archived items' }).getByRole('button', { name: /Archive & Restore/ }).click()
        await page.getByTestId('m365-archived-items').getByRole('button').click()
      }
      await expect(page.getByTestId('archived-files-workspace')).toHaveValue(workspaceId, { timeout: 30_000 })
      expect(workspaceName.length).toBeGreaterThan(0)
    })
  }

  test('a second job for the same files is refused while the first is running', async ({ request }) => {
    await request.put(`${API}/api/v1/governance/m365-archive-mode`, { headers: headers(GOV), data: { mode: 'demo', reason } })
    await request.post(`${API}/api/v1/governance/m365-archive-mode/reset-demonstration`, { headers: headers(GOV), data: { reason } })
    const mine = (await (await request.get(`${API}/api/v1/workspaces`, { headers: headers(ELEANOR) })).json()) as {
      id: string
      role?: string
      siteUrl?: string | null
    }[]
    const ws = mine.find((w) => w.role === 'Owner' && w.siteUrl)
    test.skip(!ws, 'No owned workspace with a site.')
    const body = { kind: 'inactive', driveId: 'drive-docs', folder: '', olderThanDays: 30, reason }
    const send = () => request.post(`${API}/api/v1/workspaces/${ws!.id}/file-archive/jobs`, { headers: headers(ELEANOR), data: body })
    const [a, b] = await Promise.all([send(), send()])
    test.skip(a.status() === 404 && b.status() === 404, 'No Documents library here.')
    expect([a.status(), b.status()].sort()).toEqual([202, 409]) // one accepted, one refused
    const refused = a.status() === 409 ? a : b
    expect(await refused.text()).toContain('already being archived')
  })

  test('a file archive job runs simulated, with sizes and history, and counts in the total', async ({ request }) => {
    test.setTimeout(120_000)
    await request.put(`${API}/api/v1/governance/m365-archive-mode`, { headers: headers(GOV), data: { mode: 'demo', reason } })
    const mine = (await (await request.get(`${API}/api/v1/workspaces`, { headers: headers(ELEANOR) })).json()) as {
      id: string
      role?: string
      siteUrl?: string | null
    }[]
    const ws = mine.find((w) => w.role === 'Owner' && w.siteUrl)
    test.skip(!ws, 'No owned workspace with a site.')
    await request.post(`${API}/api/v1/governance/m365-archive-mode/reset-demonstration`, { headers: headers(GOV), data: { reason } })
    // Documents: files not modified for 30 days are archived; pages and the like are skipped, as live.
    const made = await request.post(`${API}/api/v1/workspaces/${ws!.id}/file-archive/jobs`, {
      headers: headers(ELEANOR),
      data: { kind: 'inactive', driveId: 'drive-docs', folder: '', olderThanDays: 30, reason },
    })
    test.skip(made.status() === 404, 'No Documents library here.')
    expect(made.ok(), await made.text()).toBeTruthy()
    const job = (await made.json()) as { id: string }
    const finished = async () =>
      (await (await request.get(`${API}/api/v1/file-archive/jobs/${job.id}`, { headers: headers(ELEANOR) })).json()) as {
        status: string
        totals: { archived: number }
      }
    await expect.poll(async () => (await finished()).status, { timeout: 90_000 }).toBe('Completed')
    const archivedCount = (await finished()).totals.archived
    expect(archivedCount).toBeGreaterThan(0)
    const archived = (await (await request.get(`${API}/api/v1/workspaces/${ws!.id}/archived-files`, { headers: headers(ELEANOR) })).json()) as {
      size: number
    }[]
    expect(archived.length).toBe(archivedCount)
    const history = (await (await request.get(`${API}/api/v1/workspaces/${ws!.id}/file-archive/jobs`, { headers: headers(ELEANOR) })).json()) as { id: string }[]
    expect(history.map((j) => j.id)).toContain(job.id)
    const inv = (await (await request.get(`${API}/api/v1/archive-demonstration/inventory`, { headers: headers(ELEANOR) })).json()) as {
      files: { count: number; bytes: number }
    }
    expect(inv.files.count).toBe(archivedCount)
    expect(inv.files.bytes).toBe(archived.reduce((a, f) => a + f.size, 0))
  })

  test('someone who is not a Service Administrator can neither change the mode nor reset', async ({ request }) => {
    const seen = await request.get(`${API}/api/v1/governance/m365-archive-mode`, { headers: headers(JAMES) })
    expect(seen.status()).toBe(403) // configuration is read by Service Administrators only (S2, 28 Dec 2026)
    const put = await request.put(`${API}/api/v1/governance/m365-archive-mode`, { headers: headers(JAMES), data: { mode: 'demo', reason } })
    expect(put.status()).toBe(403)
    const reset = await request.post(`${API}/api/v1/governance/m365-archive-mode/reset-demonstration`, { headers: headers(JAMES), data: { reason } })
    expect(reset.status()).toBe(403)
  })
})
