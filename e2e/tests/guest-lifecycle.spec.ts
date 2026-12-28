import { expect, test, type APIRequestContext, type Page } from '@playwright/test'

/**
 * Guest User Creation, Management and Renewal, Workspace Renewal and the lifecycle policies,
 * through the real UI in both themes (local demo identities only).
 *
 * - A requester asks for two guests on one request, with shared sponsors; each row is checked;
 *   a sponsor approves from My Tasks and the remaining stage is approved; the guests are recorded
 *   (invitations are off, so "not sent") and listed for their sponsors with both sponsors.
 *   The requester is the Primary sponsor by default, shown by name, and nominates someone else with Edit.
 * - A sponsor renews a guest through the guided steps.
 * - A Business Owner opens a workspace renewal from My Tasks: one page with the Business Owners,
 *   the Members and Visitors and the classification, up to completion, which is left unsent so no
 *   review record is left behind.
 * - A Service Administrator opens Administration → Workspace Renewal & Ownership: the counters,
 *   the filters and a workspace's actions (nothing is changed).
 * - A governance administrator changes a schedule, sees its timeline, saves with a reason and
 *   puts it back.
 *
 * Every run uses new guest addresses; nothing in Microsoft 365 is touched (local API).
 */

const API = process.env.API_URL ?? 'http://localhost:8000'
const ELEANOR = 'eleanor.vance@cloudaventa.onmicrosoft.com'
const JAMES = 'james.whitfield@cloudaventa.onmicrosoft.com'
const GOV = 'gov.admin@cloudaventa.onmicrosoft.com'
const SHOTS = 'test-results/guest-lifecycle'

async function as(page: Page, upn: string) {
  await page.unrouteAll({ behavior: 'ignoreErrors' })
  await page.route('**/api/v1/**', (route) => route.continue({ headers: { ...route.request().headers(), 'x-polaris-user': upn } }))
}

async function openAs(page: Page, upn: string, theme: 'modern' | 'classic', view: string) {
  await page.addInitScript((t) => localStorage.setItem('polaris-ui-theme', t), theme)
  await as(page, upn)
  await page.goto(`/?view=${view}`)
}

async function api<T>(request: APIRequestContext, upn: string, method: 'get' | 'post', path: string, data?: unknown): Promise<T> {
  const r = await request[method](`${API}/api/v1${path}`, { headers: { 'x-polaris-user': upn }, data })
  expect(r.ok(), `${method} ${path}: ${r.status()} ${await r.text()}`).toBeTruthy()
  return (await r.json()) as T
}

/** Approve every remaining stage as whoever may decide it (an administrator exception says why). */
async function approveRest(request: APIRequestContext, id: string) {
  for (let i = 0; i < 4; i++) {
    const req = await api<{ status: string }>(request, ELEANOR, 'get', `/guest-requests/${id}`)
    if (req.status !== 'Awaiting Approval') return req
    for (const upn of [JAMES, 'priya.nair@cloudaventa.onmicrosoft.com', GOV]) {
      const view = await api<{ canDecide: boolean }>(request, upn, 'get', `/guest-requests/${id}`).catch(() => ({ canDecide: false }))
      if (view.canDecide) {
        await api(request, upn, 'post', `/guest-requests/${id}/approve`, { comment: 'Approved for the end-to-end test engagement.' })
        break
      }
    }
  }
  return api<{ status: string }>(request, ELEANOR, 'get', `/guest-requests/${id}`)
}

for (const theme of ['modern', 'classic'] as const) {
  test.describe(`Guest lifecycle (${theme})`, () => {
    test.skip(!!process.env.PRODUCTION, 'local demo identities only')

    test('Guest Users is in the navigation above Guest Access and opens the inventory', async ({ page }) => {
      await openAs(page, ELEANOR, theme, 'renspace')
      const nav = page.locator('[data-sidebar="content"]')
      await expect(nav).toBeVisible()
      if (theme === 'modern') {
        const ws = nav.getByTestId('nav-group-workspaces')
        if ((await ws.getAttribute('aria-expanded')) !== 'true') await ws.click()
      }
      const entries = nav.locator('[data-sidebar="menu-button"], [data-sidebar="menu-sub-button"]')
      const labels = (await entries.allInnerTexts()).map((t) => t.trim())
      const users = labels.findIndex((t) => t.startsWith('Guest Users'))
      expect(users, labels.join(' | ')).toBeGreaterThan(-1)
      // Guest Access (administrators only) stays, directly below Guest Users.
      const access = labels.findIndex((t) => t.startsWith('Guest Access'))
      if (access > -1) expect(access, labels.join(' | ')).toBe(users + 1)
      await entries.filter({ hasText: 'Guest Users' }).first().click()
      const p = page.getByTestId('guest-users-page')
      await expect(p).toBeVisible()
      await expect(p.getByTestId('guest-new-request')).toHaveText(/Create Guest Users/)
      await expect(p.getByRole('columnheader', { name: 'Account' }).or(p.getByText(/don’t sponsor a guest yet|No guest is governed/))).toBeVisible()
      await page.screenshot({ path: `${SHOTS}/${theme}-guest-users-nav.png`, fullPage: true })
      await p.getByTestId('guest-new-request').click()
      await expect(page.getByTestId('guest-request-page')).toContainText('Create Guest Users')
    })

    test('several guests are asked for on one request, approved by a sponsor, and listed with both sponsors', async ({ page, request }) => {
      const run = `${theme}-${Date.now()}`
      const first = `ann.${run}@partner-e2e.example`
      const second = `ben.${run}@partner-e2e.example`

      await openAs(page, ELEANOR, theme, 'renspace')
      await page.getByTestId('renspace-ask-guest').click()
      const form = page.getByTestId('guest-request-page')
      await expect(form).toBeVisible()
      // The requester is filled in as Primary sponsor, not asked for; both sponsors are required.
      await expect(form.getByTestId('shared-primary')).toContainText('Eleanor Vance (you)')
      await expect(form.getByTestId('shared-primary').getByRole('combobox')).toHaveCount(0)
      await form.getByTestId('shared-primary').getByRole('button', { name: 'Edit the Primary sponsor' }).click()
      await form.getByTestId('shared-primary').getByLabel('Primary sponsor').fill('James')
      await page.getByRole('option', { name: /James Whitfield/ }).click()
      await form.getByTestId('shared-secondary').getByLabel('Secondary sponsor').fill('Priya')
      await page.getByRole('option', { name: /Priya Nair/ }).click()

      const row = form.getByTestId('guest-request-row').first()
      await row.getByLabel('First name, guest 1').fill('Ann')
      await row.getByLabel('Last name, guest 1').fill('Lee')
      await row.getByTestId('guest-email').fill(first)
      // A second guest by pasting a line.
      await form.getByTestId('guest-paste-open').click()
      await form.getByTestId('guest-paste').fill(`${second}, Ben, Okoro, Partner LLP`)
      await form.getByTestId('guest-paste-add').click()
      await expect(form.getByTestId('guest-request-row')).toHaveCount(2)
      await expect(form.getByTestId('guest-row-ok')).toHaveCount(2)

      // A row with a mistake shows it on the row and stops the request.
      await form.getByTestId('guest-add-row').click()
      await form.getByTestId('guest-request-row').nth(2).getByTestId('guest-email').fill('not-an-address')
      await expect(form.getByTestId('guest-row-problems').first()).toContainText('valid email')
      await form.getByTestId('guest-justification').fill('External auditors for the year-end engagement.')
      await expect(form.getByTestId('guest-request-submit')).toBeDisabled()
      await page.screenshot({ path: `${SHOTS}/${theme}-new-request-problem.png`, fullPage: true })
      await form.getByRole('button', { name: 'Remove guest 3' }).click()
      await expect(form.getByTestId('guest-request-submit')).toBeEnabled()
      await page.screenshot({ path: `${SHOTS}/${theme}-new-request-ready.png`, fullPage: true })
      await form.getByTestId('guest-request-submit').click()
      await expect(page.getByTestId('guest-request-done')).toContainText('2 guests · Awaiting Approval')

      // The requester sees it under My Requests, and can't approve it.
      const mine = await api<{ items: { id: string; guests: { email: string }[] }[] }>(request, ELEANOR, 'get', '/guest-requests/mine')
      const req = mine.items.find((r) => r.guests.some((g) => g.email === first))!
      expect(req).toBeTruthy()

      // It is on the requester's My Requests; opening it shows the guests and the stages, with no Approve.
      await page.goto('/?view=my-requests')
      await page.getByTestId('my-requests-page').getByRole('row', { name: /2 new guests/ }).first().getByRole('button', { name: /Open/ }).click()
      const own = page.getByTestId('request-details').getByTestId('guest-request-card')
      await expect(own.getByTestId('guest-request-guest')).toHaveCount(2)
      await expect(own.getByTestId('guest-request-approve')).toHaveCount(0)
      await page.keyboard.press('Escape')

      // A sponsor decides it from My Tasks → Approvals.
      await as(page, JAMES)
      await page.goto('/?view=approvals')
      const section = page.getByTestId('pending-approvals')
      const card = section.getByTestId('guest-request-approval').filter({ hasText: first }).getByTestId('guest-request-card')
      await expect(card.getByTestId('guest-request-guest')).toHaveCount(2)
      await page.screenshot({ path: `${SHOTS}/${theme}-sponsor-approval.png` })
      await card.getByTestId('guest-request-approve').click()
      // Decided: it moves on to the next stage and is no longer waiting on this sponsor.
      await expect(section.getByTestId('guest-request-approval').filter({ hasText: first })).toHaveCount(0)

      const done = await approveRest(request, req.id)
      expect(['Completed', 'Completed with exceptions']).toContain(done.status)

      // Listed for the sponsor, with both sponsors, the invitation not sent, and a renewal date.
      await page.goto('/?view=guest-users')
      const list = page.getByTestId('guest-users-page')
      const ann = list.getByTestId('guest-user-row').filter({ hasText: first })
      await expect(ann).toContainText('Not sent')
      await expect(ann).toContainText('Due 20')
      await expect(list.getByTestId('guest-invitations-off')).toBeVisible()
      await ann.getByRole('button', { name: 'Details' }).click()
      const details = page.getByTestId('guest-details')
      await expect(details).toContainText(JAMES)
      await expect(details).toContainText('priya.nair@cloudaventa.onmicrosoft.com')
      await expect(details).toContainText('AuditLog.Read.All')
      await page.screenshot({ path: `${SHOTS}/${theme}-guest-details.png` })
      await page.keyboard.press('Escape')
      await page.screenshot({ path: `${SHOTS}/${theme}-guest-users.png`, fullPage: true })

      // The sponsor renews a guest through the guided steps.
      const guest = (await api<{ items: { id: string; email: string }[] }>(request, JAMES, 'get', '/guests?scope=mine')).items.find((g) => g.email === first)!
      await page.evaluate((id) => sessionStorage.setItem('renorys.lifecycle-target.guest-renewal', id), guest.id)
      await page.goto('/?view=guest-renewal')
      const renewal = page.getByTestId('guest-renewal-page')
      await expect(renewal.getByTestId('guest-renewal-overview')).toContainText('As a sponsor you answer for this guest')
      await page.screenshot({ path: `${SHOTS}/${theme}-guest-renewal-overview.png`, fullPage: true })
      await renewal.getByTestId('guest-start-renewal').click()
      await expect(renewal.getByTestId('sponsor-check')).toHaveCount(2)
      await renewal.getByRole('button', { name: 'Continue' }).click()
      await expect(renewal.getByTestId('guest-renewal-access')).toBeVisible()
      await renewal.getByRole('button', { name: 'Continue' }).click()
      await renewal.getByTestId('guest-renew-submit').click()
      await expect(page.getByTestId('guest-renewal-page')).toContainText('is renewed until')
      await page.screenshot({ path: `${SHOTS}/${theme}-guest-renewed.png` })
    })

    test('a Business Owner renews a workspace on one page from My Tasks', async ({ page }) => {
      await openAs(page, ELEANOR, theme, 'my-tasks')
      await page.getByRole('tab', { name: /Access Reviews/ }).click()
      const tasks = page.getByTestId('renewal-tasks')
      await expect(tasks.getByTestId('renewal-task').first()).toBeVisible()
      await page.screenshot({ path: `${SHOTS}/${theme}-my-tasks-renewals.png`, fullPage: true })
      await tasks.locator('[data-kind="workspace"]').first().getByTestId('renewal-open').click()

      const p = page.getByTestId('workspace-renewal-page')
      // Business Owners with their validity, then the Owners, Members and Visitors, then the classification.
      await expect(p.getByTestId('renewal-owners').getByTestId('owner-check').first()).toBeVisible()
      await expect(p.getByTestId('renewal-people')).toBeVisible()
      await expect(p.getByTestId('renewal-section-owners')).toBeVisible()
      // Invalid people are never offered "Keep": they are removed as part of the renewal.
      for (const row of await p.locator('[data-testid="renewal-person"][data-invalid="true"]').all()) {
        await expect(row.getByTestId('renewal-person-invalid')).toBeVisible()
        await expect(row.getByTestId('decision-keep')).toHaveCount(0)
      }
      await page.screenshot({ path: `${SHOTS}/${theme}-workspace-renewal.png`, fullPage: true })

      const submit = p.getByTestId('workspace-renew-submit')
      if (await submit.count()) {
        await expect(submit).toBeDisabled() // no classification decision yet
        await p.getByTestId('classification-confirm').click()
        // An invalid Business Owner must be replaced first; otherwise it is ready to complete.
        const invalidOwner = (await p.locator('[data-testid="owner-check"][data-invalid="true"]').count()) > 0
        if (invalidOwner) await expect(p.getByTestId('renewal-blockers')).toContainText('Replace the invalid Business Owner')
        if (await p.getByTestId('renewal-blockers').count()) await expect(p.getByTestId('renewal-blockers')).not.toContainText('Confirm the classification')
        else await expect(submit).toBeEnabled()
        await page.screenshot({ path: `${SHOTS}/${theme}-workspace-renewal-ready.png`, fullPage: true })
      }
      // Not completed here: completion is a lasting review record that other suites read; it is
      // covered by the API tests (test_guest_lifecycle.py).
    })

    test('a Service Administrator reviews workspace renewal and ownership', async ({ page }) => {
      await openAs(page, GOV, theme, 'workspace-oversight')
      const p = page.getByTestId('workspace-oversight-page')
      await expect(p.getByTestId('oversight-figures')).toBeVisible()
      await expect(p.getByTestId('oversight-table')).toBeVisible()
      await expect(p.getByTestId('oversight-enforcement')).toContainText('RENORYS only')
      await page.screenshot({ path: `${SHOTS}/${theme}-workspace-oversight.png`, fullPage: true })
      for (const name of [/Upcoming renewals/, /Overdue/, /Invalid owners/, /No valid owners/, /Locked/, /^All/]) {
        await p.getByRole('tab', { name }).click()
        await expect(p.getByTestId('oversight-table')).toBeVisible()
      }
      const row = p.getByTestId('oversight-row').first()
      if (await row.count()) {
        await row.click()
        const d = page.getByTestId('oversight-details')
        await expect(d.getByTestId('oversight-check')).toBeVisible()
        await expect(d.getByTestId('oversight-escalate')).toBeVisible()
        await expect(d.getByTestId('oversight-lock').or(d.getByTestId('oversight-unlock'))).toBeVisible()
        // A lock needs a reason of at least 20 characters; cancelled, so nothing changes.
        if (await d.getByTestId('oversight-lock').count()) {
          await d.getByTestId('oversight-lock').click()
          await d.getByLabel('Reason').fill('too short')
          await expect(d.getByTestId('oversight-submit')).toBeDisabled()
          await d.getByRole('button', { name: 'Cancel' }).click()
        }
        await page.screenshot({ path: `${SHOTS}/${theme}-workspace-oversight-details.png` })
        await page.keyboard.press('Escape')
      }
    })

    test('a governance administrator changes a schedule with a reason and sees its timeline', async ({ page, request }) => {
      const before = await api<{ policy: Record<string, unknown> }>(request, GOV, 'get', '/lifecycle-policy')
      await openAs(page, GOV, theme, 'settings&section=workspace-renewal')
      const section = page.getByTestId('lifecycle-policy-workspace')
      await expect(section.getByTestId('policy-ext')).toBeVisible()
      const notices = section.getByLabel('External Limited notices')
      const was = await notices.inputValue()
      await notices.fill(was === '3' ? '2' : '3')
      await expect(section.getByTestId('policy-ext').getByTestId('policy-timeline')).toContainText('Notice')
      await section.getByLabel('Reason for the change').fill('End-to-end test of the lifecycle policy.')
      await section.getByTestId('policy-save').click()
      await expect(section).toContainText('Saved as version')
      await section.scrollIntoViewIfNeeded()
      await page.screenshot({ path: `${SHOTS}/${theme}-lifecycle-policy.png`, fullPage: true })
      // Put it back as it was.
      const r = await request.put(`${API}/api/v1/lifecycle-policy`, {
        headers: { 'x-polaris-user': GOV },
        data: { policy: before.policy, reason: 'End-to-end test: restoring the policy.' },
      })
      expect(r.ok()).toBeTruthy()
    })
  })
}
