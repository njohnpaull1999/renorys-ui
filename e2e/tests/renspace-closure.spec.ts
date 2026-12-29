import { expect, test, type APIRequestContext, type Page } from '@playwright/test'

/**
 * RenSpace V1 closure (Part 3) through the real UI, in both themes:
 * a single-owner workspace's Business Owner addition is approved by the owner and
 * the nominee, never an administrator; a standalone SharePoint site's
 * ownership is shown from its own groups and can't be changed while the model
 * is off; the technical ownership identity is checked, not assumed; and Guest
 * Access is paged by the server.
 *
 * Nothing is left behind: the request raised here is cancelled, never
 * approved, so no owner changes. (Approval is covered by the API tests.)
 */

const API = process.env.API_URL ?? 'http://localhost:8000'
const JAMES = 'james.whitfield@cloudaventa.onmicrosoft.com' // the only owner of FA-ProjectMeridian-SCONF
const ELEANOR = 'eleanor.vance@cloudaventa.onmicrosoft.com' // owns other workspaces; not an administrator
const SOFIA = 'sofia.marchetti@cloudaventa.onmicrosoft.com'
const GOV = 'gov.admin@cloudaventa.onmicrosoft.com' // platform administrator
const SINGLE = 'ws-meridian'
const STANDALONE = 'IT-LegacyFileShareMigration-INT'
const SHOTS = 'test-results/renspace'
const who = (upn: string) => ({ 'x-polaris-user': upn })

async function openAs(page: Page, upn: string, theme: 'modern' | 'classic', view: string) {
  await page.addInitScript((t) => localStorage.setItem('polaris-ui-theme', t), theme)
  await page.unrouteAll({ behavior: 'ignoreErrors' })
  await page.route('**/api/v1/**', (route) => route.continue({ headers: { ...route.request().headers(), ...who(upn) } }))
  await page.goto(`/?view=${view}`)
}

async function cancelOpen(request: APIRequestContext) {
  const mine = (await (await request.get(`${API}/api/v1/workspace-changes/mine`, { headers: who(JAMES) })).json()) as {
    items: { id: string; canCancel: boolean }[]
  }
  for (const r of mine.items.filter((x) => x.canCancel)) {
    await request.post(`${API}/api/v1/workspace-changes/${r.id}/cancel`, { headers: who(JAMES) })
  }
}

for (const theme of ['modern', 'classic'] as const) {
  test.describe(`RenSpace closure (${theme})`, () => {
    test.skip(!!process.env.PRODUCTION, 'local demo identities only')
    test.beforeEach(async ({ request }) => cancelOpen(request))
    test.afterEach(async ({ request }) => cancelOpen(request))

    test('a single-owner workspace: the owner and the nominee approve a Business Owner addition, not an administrator', async ({ page, request }) => {
      const raised = await request.post(`${API}/api/v1/workspaces/${SINGLE}/changes`, {
        headers: who(JAMES),
        data: { kind: 'owner-add', subject: SOFIA, justification: 'Sofia will co-own this workspace from next quarter.' },
      })
      expect(raised.status(), await raised.text()).toBe(201)
      const change = (await raised.json()) as { id: string; exceptionPending: boolean; stages: { key: string; approver: string }[] }
      expect(change.exceptionPending).toBe(false)
      expect(change.stages.map((s) => [s.key, s.approver.toLowerCase()])).toEqual([['nominee', JAMES], ['nominee', SOFIA]])

      // Neither an administrator nor an owner of other workspaces is asked, or can decide it.
      for (const outsider of [GOV, ELEANOR]) {
        const list = (await (await request.get(`${API}/api/v1/workspace-changes/approvals`, { headers: who(outsider) })).json()) as { items: { id: string }[] }
        expect(list.items.map((i) => i.id)).not.toContain(change.id)
        const refused = await request.post(`${API}/api/v1/workspace-changes/${change.id}/approve`, { headers: who(outsider), data: { comment: 'x'.repeat(40) } })
        expect([403, 404]).toContain(refused.status())
      }
      // Sequential: the requester (the sole owner, Primary) has it to approve first; the nominee's task
      // opens once the Primary has approved.
      const mine = (await (await request.get(`${API}/api/v1/workspace-changes/approvals`, { headers: who(JAMES) })).json()) as { items: { id: string }[] }
      expect(mine.items.map((i) => i.id)).toContain(change.id)
      const early = (await (await request.get(`${API}/api/v1/workspace-changes/approvals`, { headers: who(SOFIA) })).json()) as { items: { id: string }[] }
      expect(early.items.map((i) => i.id)).not.toContain(change.id)
      const tooSoon = await request.post(`${API}/api/v1/workspace-changes/${change.id}/approve`, { headers: who(SOFIA), data: {} })
      expect(tooSoon.status()).toBe(403)
      expect(await tooSoon.text()).toContain('Primary approval comes first')
      const primary = await request.post(`${API}/api/v1/workspace-changes/${change.id}/approve`, { headers: who(JAMES), data: {} })
      expect(primary.status(), await primary.text()).toBe(200)
      expect((await primary.json()).approvalProgress.stage).toBe('Awaiting Secondary Approval')

      await openAs(page, SOFIA, theme, 'approvals')
      const entry = page.getByTestId('pending-approvals').getByTestId('pending-approval').filter({ hasText: 'Sofia Marchetti' }).first()
      await expect(entry.getByTestId('approval-category')).toHaveText('Business Owner Change')
      const card = entry.getByTestId('workspace-change-card')
      await expect(card.getByTestId('approve-change')).toHaveText(/^\s*Approve\s*$/)
      await expect(card.getByTestId('change-waiting')).toContainText('Both nominated Business Owners approve')
      await expect(entry.getByTestId('pending-approval-stage')).toContainText('Awaiting Secondary Approval')
      const progress = card.getByTestId('approval-progress')
      await expect(progress.getByTestId('approval-approver').first()).toHaveAttribute('data-status', 'Approved')
      await expect(progress.getByTestId('approval-approver').nth(1)).toHaveAttribute('data-status', 'Awaiting approval')
      await page.screenshot({ path: `${SHOTS}/${theme}-single-owner-nominee.png` })
      // Left undecided: cancelled after the test, so no owner changes.
    })

    test('replacing the sole Business Owner needs a Secondary nominated in the same request', async ({ page, request }) => {
      // Decision of 20 Dec 2026: two valid Business Owners when the replacement completes.
      const raise = (data: Record<string, unknown>) =>
        request.post(`${API}/api/v1/workspaces/${SINGLE}/changes`, {
          headers: who(JAMES),
          data: { kind: 'owner-replace', subject: SOFIA, replaces: JAMES, justification: 'Handing the workspace over to Sofia.', ...data },
        })
      const refused = await raise({})
      expect(refused.status()).toBe(409)
      expect(await refused.text()).toContain('needs a Secondary Business Owner')
      expect((await raise({ secondary: SOFIA })).status()).toBe(409) // the same person twice
      const raised = await raise({ secondary: ELEANOR })
      expect(raised.status(), await raised.text()).toBe(201)
      const change = (await raised.json()) as { stages: { approver: string }[]; summary: string; approvalProgress: { stage: string } }
      expect(change.stages.map((s) => s.approver.toLowerCase())).toEqual([SOFIA, ELEANOR])
      expect(change.summary).toContain('becomes the Secondary Business Owner')
      expect(change.approvalProgress.stage).toBe('Awaiting Primary Approval')
      await cancelOpen(request)

      // In the dialog, the Secondary picker appears for a sole owner's replacement and is required.
      await openAs(page, JAMES, theme, 'manage-workspace')
      await page.getByRole('button', { name: /FA-ProjectMeridian/ }).first().click()
      await page.getByTestId('ownership-summary').getByTestId('request-ownership-change').click()
      const dialog = page.getByTestId('change-request-dialog')
      await dialog.getByLabel('Kind of ownership change').selectOption('owner-replace')
      await dialog.getByLabel('Owner to replace').selectOption({ index: 1 })
      await expect(dialog.getByTestId('sole-owner-secondary')).toBeVisible()
      await expect(dialog.getByTestId('sole-owner-secondary')).toContainText('needs a Secondary Business Owner')
      await dialog.getByLabel('Person to make a Business Owner').fill('Sofia')
      await page.getByRole('option', { name: /Sofia Marchetti/ }).click()
      await dialog.getByLabel('Justification').fill('Handing the workspace over to Sofia next quarter.')
      await expect(dialog.getByTestId('submit-change-request')).toBeDisabled()
      await page.screenshot({ path: `${SHOTS}/${theme}-sole-owner-replace-secondary.png` })
    })

    test('a standalone site shows its own groups, and the technical identity is checked, not assumed', async ({ page }) => {
      await openAs(page, GOV, theme, 'ownership-reconciliation')
      await expect(page.getByTestId('ownership-config')).toContainText('not restricted')
      const identities = page.getByTestId('technical-identities')
      await expect(identities).toContainText('UPN or object ID')
      await expect(identities).toContainText('holds no password')
      await expect(page.getByTestId('technical-identities-none')).toBeVisible()

      await page.getByTestId('ownership-search').fill('LegacyFileShare')
      const row = page.getByTestId('ownership-row').filter({ hasText: STANDALONE })
      await expect(row).toContainText('Standalone site')
      await row.getByRole('button', { name: 'View and preview' }).click()
      const site = page.getByTestId('standalone-assessment')
      await expect(site).toContainText('no Microsoft 365 group')
      await expect(site.getByTestId('standalone-owners')).toContainText('eleanor.vance')
      await expect(site.getByTestId('standalone-admins')).toContainText('never changed')
      await expect(site.getByTestId('standalone-admins')).toContainText('gov.admin')
      await expect(site.getByTestId('standalone-permissions')).toContainText('Sites.FullControl.All')
      // The model is off: nothing can be run, and the page says why.
      await expect(page.getByTestId('ownership-blocked')).toBeVisible()
      await expect(page.getByTestId('start-reconcile')).toBeDisabled()
      await expect(page.getByTestId('start-rollback')).toBeDisabled()
      await page.screenshot({ path: `${SHOTS}/${theme}-standalone-site-ownership.png`, fullPage: true })
    })

    test('Guest Access is paged by the server, and an owner only ever gets their own workspaces', async ({ page, request }) => {
      type Page_ = {
        workspaces: { workspaceId: string; guests: unknown[] }[]
        total: number
        offset: number
        limit: number
        totals: { workspaces: number; withGuests: number }
      }
      const get = async (upn: string, qs: string) =>
        (await (await request.get(`${API}/api/v1/me/renspace/guests${qs}`, { headers: who(upn) })).json()) as Page_
      const all = await get(GOV, '')
      // Only workspaces that hold a guest are listed; the totals still count every workspace in scope.
      expect(all.total).toBe(all.totals.withGuests)
      expect(all.workspaces.every((w) => w.guests.length > 0)).toBe(true)
      const one = await get(GOV, '?limit=2')
      const two = await get(GOV, '?limit=2&offset=2')
      expect(one.workspaces).toHaveLength(Math.min(2, all.total))
      expect(two.total).toBe(all.total)
      expect(two.offset).toBe(2)
      const ids = [...one.workspaces, ...two.workspaces].map((w) => w.workspaceId)
      expect(new Set(ids).size).toBe(ids.length) // no workspace on two pages
      expect(ids).toEqual(all.workspaces.slice(0, ids.length).map((w) => w.workspaceId))
      expect((await get(GOV, '?limit=100000')).limit).toBe(200)
      const mine = await get(ELEANOR, '')
      expect(mine.total).toBeLessThanOrEqual(all.total)
      expect(mine.totals.workspaces).toBeLessThan(all.totals.workspaces)

      await openAs(page, GOV, theme, 'guest-access')
      await expect(page.getByTestId('guest-access-page')).toBeVisible()
      await expect(page.getByTestId('guest-access-row').first().or(page.getByTestId('guest-access-none'))).toBeVisible()
      // Fewer workspaces than one page here, so no pager is offered.
      if (all.total <= all.limit) await expect(page.getByTestId('guest-access-pages')).toHaveCount(0)
    })
  })
}
