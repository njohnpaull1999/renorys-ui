import { expect, test, type APIRequestContext, type Page } from '@playwright/test'

/**
 * Workspace locking, Service Desk instructions and classification change through the real UI, in both themes
 * (local API, mock Microsoft 365):
 * - Settings → Workspace locking: the Service Desk instructions and the temporary-unlock days are saved.
 * - A locked workspace shows Business Owners "Workspace access suspended" with the Service Desk instructions,
 *   and no way to unlock it themselves.
 * - Workspace oversight: a Service Administrator unlocks with a ticket reference and a justification.
 * - Manage workspace: a Business Owner requests a classification change; once approved the classification,
 *   name suffix and next certification date are updated (certification is recalculated, not restarted).
 */

const API = process.env.API_URL ?? 'http://localhost:8000'
const ELEANOR = 'eleanor.vance@cloudaventa.onmicrosoft.com'
const JAMES = 'james.whitfield@cloudaventa.onmicrosoft.com'
const PRIYA = 'priya.nair@cloudaventa.onmicrosoft.com'
const TOM = 'tom.beckett@cloudaventa.onmicrosoft.com'
const GOV = 'gov.admin@cloudaventa.onmicrosoft.com'
const SHOTS = 'test-results/workspace-locking'
const DESK = 'Raise a ticket in the <a href="https://servicedesk.example.com">IT Service Portal</a> or call 0800 000 000.'

async function as(page: Page, upn: string) {
  await page.unrouteAll({ behavior: 'ignoreErrors' })
  await page.route('**/api/v1/**', (route) => route.continue({ headers: { ...route.request().headers(), 'x-polaris-user': upn } }))
}

async function openAs(page: Page, upn: string, theme: 'modern' | 'classic', view: string, target?: [string, string]) {
  await page.addInitScript(
    ([t, tgt]) => {
      localStorage.setItem('polaris-ui-theme', t as string)
      if (tgt) sessionStorage.setItem(`renorys.lifecycle-target.${tgt[0]}`, tgt[1])
    },
    [theme, target ?? null] as const,
  )
  await as(page, upn)
  await page.goto(`/?view=${view}`)
}

async function api<T>(request: APIRequestContext, upn: string, method: 'get' | 'post' | 'put', path: string, data?: unknown): Promise<T> {
  const r = await request[method](`${API}/api/v1${path}`, { headers: { 'x-polaris-user': upn }, data })
  expect(r.ok(), `${method} ${path}: ${r.status()} ${await r.text()}`).toBeTruthy()
  return (await r.json()) as T
}

interface Ws { id: string; displayName: string; sensitivity: string; status: string; primaryOwner?: string; owners?: string[] }

/** A test-created Internal workspace Eleanor owns, not locked, that can be reclassified. */
async function pickWorkspace(request: APIRequestContext, used: Set<string>): Promise<Ws> {
  const list = await api<Ws[] | { items: Ws[] }>(request, ELEANOR, 'get', '/workspaces')
  const all = Array.isArray(list) ? list : list.items
  for (const w of all.filter((x) => x.displayName.startsWith('IT-Auto') && x.sensitivity === 'Internal' && x.status === 'Active' && !used.has(x.id))) {
    const o = await api<{ canRequest: boolean; pending: unknown; choices: { value: string; problems: string[] }[] }>(
      request, ELEANOR, 'get', `/workspaces/${w.id}/classification-change`)
    if (o.canRequest && !o.pending && o.choices.some((c) => c.value === 'Confidential' && !c.problems.length)) {
      used.add(w.id)
      return w
    }
  }
  throw new Error('No test workspace to use: run create-workspace.spec.ts first.')
}

test.describe.serial('Workspace locking, Service Desk and classification change', () => {
  test.skip(!!process.env.PRODUCTION, 'local demo identities only')
  const used = new Set<string>()
  let original: Record<string, unknown> | null = null

  test.beforeAll(async ({ request }) => {
    original = await api<Record<string, unknown>>(request, GOV, 'get', '/governance/lock-settings')
  })
  test.afterAll(async ({ request }) => {
    if (!original) return
    await request.put(`${API}/api/v1/governance/lock-settings`, {
      headers: { 'x-polaris-user': GOV },
      data: {
        temporaryUnlockDays: original.temporaryUnlockDays,
        temporaryUnlockMaxDays: original.temporaryUnlockMaxDays,
        ownerRemediationDays: original.ownerRemediationDays,
        classificationRemediationDays: original.classificationRemediationDays,
        serviceDeskInstructions: original.serviceDeskInstructions ?? '',
        reason: 'Restored after the end-to-end locking test.',
      },
    })
  })

  for (const theme of ['modern', 'classic'] as const) {
    test(`${theme}: Service Administrator saves the Service Desk instructions and unlock days`, async ({ page }) => {
      await openAs(page, GOV, theme, 'settings&section=locking')
      const s = page.getByTestId('lock-settings')
      await expect(s).toBeVisible({ timeout: 60_000 })
      // When the scheduled and in-use lifecycle runs last ran.
      await expect(s.getByTestId('lifecycle-runs')).toContainText('Lifecycle processing')
      await expect(s.getByTestId('lifecycle-runs-job')).toContainText('Scheduled:')
      await s.getByTestId('lock-settings-temporaryUnlockDays').fill(theme === 'modern' ? '4' : '3')
      await s.getByTestId('lock-settings-temporaryUnlockMaxDays').fill('14')
      const editor = s.getByTestId('service-desk-editor').locator('[contenteditable="true"]')
      await editor.click()
      await editor.press('ControlOrMeta+a')
      await editor.pressSequentially('Raise a ticket in the IT Service Portal or call 0800 000 000.')
      await s.getByTestId('lock-settings-reason').fill('End-to-end check of the Service Desk instructions.')
      await s.getByTestId('lock-settings-save').click()
      await expect(s.getByRole('status')).toBeVisible()
      await s.scrollIntoViewIfNeeded()
      await page.screenshot({ path: `${SHOTS}/${theme}-settings-workspace-locking.png`, fullPage: true })
    })

    test(`${theme}: a locked workspace shows the Business Owner the Service Desk instructions; a Service Administrator unlocks it with a ticket`, async ({ page, request }) => {
      test.setTimeout(120_000)
      // Instructions with a link, as an administrator would enter them.
      const s = await api<Record<string, unknown>>(request, GOV, 'get', '/governance/lock-settings')
      await api(request, GOV, 'put', '/governance/lock-settings', {
        temporaryUnlockDays: 3, temporaryUnlockMaxDays: 14,
        ownerRemediationDays: s.ownerRemediationDays, classificationRemediationDays: s.classificationRemediationDays,
        serviceDeskInstructions: DESK, reason: 'End-to-end check of the Service Desk instructions.',
      })
      const ws = await pickWorkspace(request, used)
      await api(request, GOV, 'post', `/workspace-oversight/${ws.id}/lock`, { text: 'End-to-end check of a manual lock.' })

      // Business Owner: access suspended, Service Desk instructions, no unlock.
      await openAs(page, ELEANOR, theme, 'workspace-renewal', ['workspace-renewal', ws.id])
      const card = page.getByTestId('workspace-renewal-locked')
      await expect(card).toBeVisible({ timeout: 60_000 })
      await expect(card).toContainText('IT Service Portal')
      await expect(card.getByRole('link', { name: 'IT Service Portal' })).toHaveAttribute('href', 'https://servicedesk.example.com')
      await expect(page.getByRole('button', { name: /unlock/i })).toHaveCount(0)
      await page.screenshot({ path: `${SHOTS}/${theme}-business-owner-locked.png`, fullPage: true })

      // A Business Owner can't unlock through the API either.
      const refused = await request.post(`${API}/api/v1/workspace-oversight/${ws.id}/unlock`, {
        headers: { 'x-polaris-user': ELEANOR }, data: { ticket: 'INC0001', justification: 'Trying to unlock my own workspace.' },
      })
      expect(refused.status()).toBe(403)

      // Service Administrator: ticket and justification are both required.
      await page.close()
      const admin = await page.context().newPage()
      await openAs(admin, GOV, theme, 'workspace-oversight', ['workspace-oversight', ws.id])
      const d = admin.getByTestId('oversight-details')
      if (!(await d.isVisible().catch(() => false))) {
        const p = admin.getByTestId('workspace-oversight-page')
        await expect(p.getByTestId('oversight-table')).toBeVisible({ timeout: 60_000 })
        const search = p.getByRole('searchbox').or(p.getByPlaceholder(/search/i)).first()
        if (await search.count()) await search.fill(ws.displayName)
        await p.getByTestId('oversight-row').filter({ hasText: ws.displayName }).first().click()
      }
      await expect(d).toBeVisible()
      await d.getByTestId('oversight-unlock').click()
      const submit = d.getByTestId('oversight-submit')
      await d.getByLabel('Justification').fill('Business Owner confirmed the work is complete; Service Desk approved.')
      await expect(submit).toBeDisabled() // no ticket yet
      await d.getByTestId('oversight-ticket').fill(`RITM-${theme}-0042`)
      await expect(submit).toBeEnabled()
      await admin.screenshot({ path: `${SHOTS}/${theme}-oversight-unlock.png` })
      await submit.click()
      await expect(d.getByRole('status')).toContainText('Unlocked')
      await admin.screenshot({ path: `${SHOTS}/${theme}-oversight-unlocked.png` })

      const row = await api<{ locked: boolean; history?: { what: string; detail?: string }[] }>(request, GOV, 'get', `/workspace-oversight/${ws.id}`)
      expect(row.locked).toBe(false)
    })

    test(`${theme}: a Business Owner requests a classification change; once approved the certification date is recalculated`, async ({ page, request }) => {
      test.setTimeout(120_000)
      const ws = await pickWorkspace(request, used)
      await openAs(page, ELEANOR, theme, 'manage-workspace')
      await page.getByRole('button', { name: new RegExp(ws.displayName) }).first().click()
      if (theme === 'modern') await page.getByRole('button', { name: 'Actions' }).click()
      await page.getByTestId('workspace-reclassify').click()
      const dialog = page.getByTestId('reclassify-dialog')
      await expect(dialog).toBeVisible()
      const choice = dialog.getByTestId('reclassify-choice').filter({ hasText: 'Confidential (CONF)' }).filter({ hasNotText: 'Strictly' })
      await expect(choice).toContainText('Next certification due')
      await expect(choice).toContainText('8 months from the creation date')
      await choice.getByRole('radio').check()
      await dialog.getByTestId('reclassify-reason').fill('The workspace now holds supplier contracts and pricing.')
      await page.screenshot({ path: `${SHOTS}/${theme}-reclassify-dialog.png` })
      await dialog.getByTestId('reclassify-submit').click()
      await expect(dialog.getByTestId('reclassify-done')).toBeVisible()

      // Approve every stage as whoever may decide it.
      const mine = await api<{ items: { id: string; workspaceId: string; type?: string; status: string }[] }>(request, ELEANOR, 'get', '/workspace-changes/mine')
      const req = mine.items.find((r) => r.workspaceId === ws.id && r.status === 'Awaiting Approval')!
      expect(req, 'the classification-change request').toBeTruthy()
      for (let i = 0; i < 6; i++) {
        const v = await api<{ status: string }>(request, ELEANOR, 'get', `/workspace-changes/${req.id}`)
        if (v.status !== 'Awaiting Approval') break
        let decided = false
        for (const upn of [TOM, JAMES, PRIYA, GOV, ELEANOR]) {
          const view = await api<{ canDecide: boolean }>(request, upn, 'get', `/workspace-changes/${req.id}`).catch(() => ({ canDecide: false }))
          if (view.canDecide) {
            await api(request, upn, 'post', `/workspace-changes/${req.id}/approve`, { comment: 'Approved for the end-to-end classification test.' })
            decided = true
            break
          }
        }
        if (!decided) {
          await api(request, GOV, 'post', `/workspace-changes/${req.id}/override`, { comment: 'Administrator approval for the end-to-end classification test.' })
          break
        }
      }
      const done = await api<{ status: string }>(request, ELEANOR, 'get', `/workspace-changes/${req.id}`)
      expect(done.status).toBe('Completed')
      const after = await api<{ sensitivity: string; displayName: string }>(request, ELEANOR, 'get', `/workspaces/${ws.id}`)
      expect(after.sensitivity).toBe('Confidential')
      expect(after.displayName).toBe(ws.displayName.replace(/-INT$/, '-CONF'))

      await page.reload()
      await page.getByRole('button', { name: new RegExp(after.displayName) }).first().click()
      await expect(page.getByText(after.displayName).first()).toBeVisible()
      await page.screenshot({ path: `${SHOTS}/${theme}-reclassified.png`, fullPage: true })
    })
  }
})
