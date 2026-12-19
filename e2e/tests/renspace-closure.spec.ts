import { expect, test, type APIRequestContext, type Page } from '@playwright/test'

/**
 * RenSpace V1 closure (Part 3) through the real UI, in both themes:
 * a single-owner workspace's ownership request goes to an administrator as an
 * audited exception that needs a justification; a standalone SharePoint site's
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

    test('a single-owner workspace goes to an administrator exception that needs a justification', async ({ page, request }) => {
      const raised = await request.post(`${API}/api/v1/workspaces/${SINGLE}/changes`, {
        headers: who(JAMES),
        data: { kind: 'owner-add', subject: SOFIA, justification: 'Sofia will co-own this workspace from next quarter.' },
      })
      expect(raised.status(), await raised.text()).toBe(201)
      const change = (await raised.json()) as { id: string; exceptionPending: boolean }
      test.skip(!change.exceptionPending, 'this workspace has another owner or a delegated approver in this database')

      // An owner of other workspaces is not asked, and can't decide it.
      const others = (await (await request.get(`${API}/api/v1/workspace-changes/approvals`, { headers: who(ELEANOR) })).json()) as { items: { id: string }[] }
      expect(others.items.map((i) => i.id)).not.toContain(change.id)
      const refused = await request.post(`${API}/api/v1/workspace-changes/${change.id}/approve`, { headers: who(ELEANOR), data: { comment: 'x'.repeat(40) } })
      expect([403, 404]).toContain(refused.status())
      // Nor can the requester.
      const own = await request.post(`${API}/api/v1/workspace-changes/${change.id}/approve`, { headers: who(JAMES), data: { comment: 'x'.repeat(40) } })
      expect([403, 404]).toContain(own.status())

      // The administrator is asked, as an exception, and must say why.
      await openAs(page, GOV, theme, 'approvals')
      const card = page.getByTestId('change-approvals').getByTestId('workspace-change-card').filter({ hasText: 'Sofia Marchetti' }).first()
      await expect(card).toBeVisible()
      const approve = card.getByTestId('approve-change')
      await expect(approve).toHaveText(/Approve as an exception/)
      await approve.click()
      const dialog = page.getByTestId('exception-dialog')
      await expect(dialog).toContainText('No other Business Owner or delegated Workspace Approver')
      await expect(dialog.getByTestId('confirm-exception')).toBeDisabled()
      await dialog.locator('#exception-justification').fill('too short')
      await expect(dialog.getByTestId('confirm-exception')).toBeDisabled()
      await dialog.locator('#exception-justification').fill('The sole owner is leaving; the successor is confirmed by the practice head.')
      await expect(dialog.getByTestId('confirm-exception')).toBeEnabled()
      await page.screenshot({ path: `${SHOTS}/${theme}-administrator-exception.png` })
      await dialog.getByRole('button', { name: 'Cancel' }).click()
      await expect(dialog).toHaveCount(0)

      // Without a justification the service refuses too, whatever the browser does.
      const bare = await request.post(`${API}/api/v1/workspace-changes/${change.id}/approve`, { headers: who(GOV) })
      expect(bare.status()).toBe(409)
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
