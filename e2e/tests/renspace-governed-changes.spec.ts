import { expect, test, type APIRequestContext, type Page } from '@playwright/test'

/**
 * RenSpace V1 Part 2 through the real UI, in both themes: ownership changes by
 * request and approval, Guest Access as something an owner can act on, access
 * reviews that need a decision on every kind of access, and the
 * administrator's ownership reconciliation page.
 *
 * Each test leaves nothing behind: every request it raises ends rejected or
 * cancelled, so no owner, guest or native ownership is changed. (Approval and
 * the change itself are covered by the API tests, test_workspace_changes.py.)
 */

const API = process.env.API_URL ?? 'http://localhost:8000'
const ELEANOR = 'eleanor.vance@cloudaventa.onmicrosoft.com' // primary owner of IT-ServiceOperations-INT
const TOM = 'tom.beckett@cloudaventa.onmicrosoft.com' // its secondary owner
const PRIYA = 'priya.nair@cloudaventa.onmicrosoft.com' // no part in it
const SOFIA = 'sofia.marchetti@cloudaventa.onmicrosoft.com' // the person nominated
const GOV = 'gov.admin@cloudaventa.onmicrosoft.com' // platform administrator
const WORKSPACE = 'IT-ServiceOperations-INT'
const SHOTS = 'test-results/renspace'

async function as(page: Page, upn: string) {
  await page.unrouteAll({ behavior: 'ignoreErrors' })
  await page.route('**/api/v1/**', (route) => route.continue({ headers: { ...route.request().headers(), 'x-polaris-user': upn } }))
}

async function openAs(page: Page, upn: string, theme: 'modern' | 'classic', view: string) {
  await page.addInitScript((t) => localStorage.setItem('polaris-ui-theme', t), theme)
  await as(page, upn)
  await page.goto(`/?view=${view}`)
}

/** Cancel anything a failed run left open, so the next run starts clean. */
async function cancelOpen(request: APIRequestContext) {
  for (const upn of [ELEANOR, TOM]) {
    const headers = { 'x-polaris-user': upn }
    const mine = (await (await request.get(`${API}/api/v1/workspace-changes/mine`, { headers })).json()) as {
      items: { id: string; canCancel: boolean }[]
    }
    for (const r of mine.items.filter((x) => x.canCancel)) {
      await request.post(`${API}/api/v1/workspace-changes/${r.id}/cancel`, { headers })
    }
  }
}

for (const theme of ['modern', 'classic'] as const) {
  test.describe(`RenSpace governed changes (${theme})`, () => {
    test.skip(!!process.env.PRODUCTION, 'local demo identities only')
    test.beforeEach(async ({ request }) => cancelOpen(request))
    test.afterEach(async ({ request }) => cancelOpen(request))

    test('an ownership change is requested, waits for both nominated owners, and is rejected with a reason', async ({ page, request }) => {
      const before = await (await request.get(`${API}/api/v1/workspaces`, { headers: { 'x-polaris-user': ELEANOR } })).json()
      const ownersBefore = (before as { displayName: string; owners?: string[] }[]).find((w) => w.displayName === WORKSPACE)?.owners

      await openAs(page, ELEANOR, theme, 'manage-workspace')
      await page.getByRole('button', { name: new RegExp(WORKSPACE) }).first().click()
      const summary = page.getByTestId('ownership-summary')
      await expect(summary.getByTestId('ownership-by-request')).toContainText('by request')
      // Owner is no longer a role that can be handed out directly.
      await expect(page.getByTestId('workspace-access').getByRole('button', { name: 'Owner', exact: true })).toHaveCount(0)

      await summary.getByTestId('request-ownership-change').click()
      const dialog = page.getByTestId('change-request-dialog')
      await expect(dialog).toContainText('Nothing changes until the request is approved')
      await dialog.getByLabel('Person to make a Business Owner').fill('Sofia')
      await page.getByRole('option', { name: /Sofia Marchetti/ }).click()
      // Too short a justification can't be sent.
      await dialog.getByLabel('Justification').fill('short')
      await expect(dialog.getByTestId('submit-change-request')).toBeDisabled()
      await dialog.getByLabel('Justification').fill('Sofia is taking over service operations governance next quarter.')
      await page.screenshot({ path: `${SHOTS}/${theme}-ownership-change-request.png` })
      await dialog.getByTestId('submit-change-request').click()
      await expect(dialog).toHaveCount(0)

      const card = summary.getByTestId('workspace-change-card').first()
      await expect(card).toHaveAttribute('data-status', 'Awaiting Approval')
      await expect(card).toContainText('Sofia Marchetti becomes a Business Owner')
      await expect(card.getByTestId('change-waiting')).toContainText('Both nominated Business Owners approve')
      // Sequential: the Primary (Eleanor, the requester) first, then Sofia.
      await expect(card.getByTestId('change-waiting')).toContainText('Awaiting Primary Approval')
      await expect(card.getByTestId('change-waiting')).toContainText('eleanor.vance')
      // The requester is the Primary Business Owner, one of the two nominees: they may approve, or cancel.
      await expect(card.getByTestId('approve-change')).toBeVisible()
      await expect(card.getByRole('button', { name: 'Cancel request' })).toBeVisible()
      await summary.scrollIntoViewIfNeeded()
      await page.screenshot({ path: `${SHOTS}/${theme}-ownership-change-pending.png` })

      // It is in My Requests, with what it is waiting for.
      await page.goto('/?view=my-requests')
      const mine = page.getByTestId('my-requests-page')
      await expect(mine.getByRole('row', { name: /Ownership change: add a Business Owner/ }).first()).toContainText('Awaiting Approval')
      // Listed once; opening it shows the request card, with its stages and actions.
      await mine.getByRole('row', { name: /Ownership change: add a Business Owner/ }).first().getByRole('button', { name: /Open/ }).click()
      await expect(page.getByTestId('request-details').getByTestId('workspace-change-card')).toContainText(WORKSPACE)
      await page.keyboard.press('Escape')

      // Someone with no part in it, and an owner who isn't one of the two nominees, see nothing to decide.
      for (const outsider of [PRIYA, TOM]) {
        await as(page, outsider)
        await page.goto('/?view=approvals')
        await expect(page.getByTestId('pending-approvals')).toBeVisible()
        await expect(page.getByTestId('pending-approvals').getByTestId('workspace-change-card').filter({ hasText: WORKSPACE })).toHaveCount(0)
      }

      // Sofia's task opens only once the Primary has approved.
      await as(page, SOFIA)
      await page.goto('/?view=approvals')
      await expect(page.getByTestId('pending-approvals')).toBeVisible()
      await expect(page.getByTestId('pending-approvals').getByTestId('workspace-change-card').filter({ hasText: WORKSPACE })).toHaveCount(0)
      const raisedList = (await (await request.get(`${API}/api/v1/workspace-changes/mine`, { headers: { 'x-polaris-user': ELEANOR } })).json()) as {
        items: { id: string; workspaceName: string; status: string }[]
      }
      const cid = raisedList.items.find((i) => i.workspaceName === WORKSPACE && i.status === 'Awaiting Approval')!.id
      const primary = await request.post(`${API}/api/v1/workspace-changes/${cid}/approve`, { headers: { 'x-polaris-user': ELEANOR }, data: {} })
      expect(primary.status(), await primary.text()).toBe(200)

      // The nominee decides their nomination.
      await as(page, SOFIA)
      await page.goto('/?view=approvals')
      const pending = page.getByTestId('pending-approvals').getByTestId('workspace-change-card').filter({ hasText: WORKSPACE }).first()
      await expect(pending.getByTestId('approve-change')).toBeVisible()
      await page.getByTestId('pending-approvals').scrollIntoViewIfNeeded()
      await page.screenshot({ path: `${SHOTS}/${theme}-ownership-change-approval.png` })
      await pending.getByRole('button', { name: 'Reject' }).click()
      await page.getByRole('dialog').getByLabel('Reason').fill('Not agreed with the service owner yet.')
      await page.getByRole('dialog').getByRole('button', { name: 'Reject request' }).click()
      await expect(page.getByTestId('pending-approvals').getByTestId('workspace-change-card').filter({ hasText: WORKSPACE })).toHaveCount(0)

      // Nothing changed: the owners are who they were.
      const after = await (await request.get(`${API}/api/v1/workspaces`, { headers: { 'x-polaris-user': ELEANOR } })).json()
      expect((after as { displayName: string; owners?: string[] }[]).find((w) => w.displayName === WORKSPACE)?.owners).toEqual(ownersBefore)
      await as(page, ELEANOR)
      await page.goto('/?view=my-requests')
      await expect(page.getByTestId('my-requests-page').getByRole('row', { name: /Ownership change: add a Business Owner/ }).first()).toContainText('Rejected')
    })

    test('a guest is asked for from the workspace, and the workspace says plainly where its policy does not allow guests', async ({ page }) => {
      // Guest Access lists only workspaces that already hold guests; asking for a guest starts from the workspace.
      await openAs(page, ELEANOR, theme, 'guest-access')
      const guestPage = page.getByTestId('guest-access-page')
      await expect(guestPage.getByTestId('guest-access-scope')).toContainText('To ask for someone who isn’t a guest yet, use Guest Users')

      // Sharing disabled: no request button, and the reason is the workspace's own policy.
      await page.goto('/?view=manage-workspace')
      await page.getByRole('button', { name: /GA-ProjectAtlas-CONF/ }).first().click()
      const atlas = page.getByTestId('workspace-guest-access')
      await expect(atlas).toContainText('External sharing is disabled')
      await expect(atlas.getByTestId('request-guest-access')).toHaveCount(0)

      // Approved domains: a guest can be asked for; only an existing directory guest, with an end date.
      await page.goto('/?view=manage-workspace')
      await page.getByRole('button', { name: /FA-ProjectCedar-CONF/ }).first().click()
      const cedar = page.getByTestId('workspace-guest-access')
      await cedar.getByTestId('request-guest-access').click()
      const dialog = page.getByTestId('change-request-dialog')
      await expect(dialog).toContainText('Approved domains for this workspace: partnerfirm.com')
      await dialog.getByLabel('Guest to give access').fill('Alex')
      await page.getByRole('option', { name: /Alex Morgan/ }).click()
      await dialog.getByLabel('Days of access').fill('30')
      await dialog.getByLabel('Justification').fill('External adviser on the Cedar transaction until completion.')
      await page.screenshot({ path: `${SHOTS}/${theme}-guest-access-request.png` })
      await dialog.getByTestId('submit-change-request').click()
      // The request is routed by the organisation's approval policy. Here this workspace is behind
      // an ethical wall and no approver is assigned for it, so it is refused rather than self-approved.
      await expect(dialog.getByRole('alert').or(dialog.getByText(/No one other than the people involved can approve this/))).toBeVisible()
      await expect(dialog).toContainText(/governance approval|Workspace Approver/)
      await dialog.getByRole('button', { name: 'Cancel' }).click()
      await page.screenshot({ path: `${SHOTS}/${theme}-guest-access.png`, fullPage: true })
    })

    test('an access review needs a decision on every kind of access, and names what it cannot review', async ({ page }) => {
      await openAs(page, ELEANOR, theme, 'access-reviews')
      const row = page.getByTestId('access-review-row').filter({ hasText: 'FA-ProjectCedar-CONF' }).first()
      await row.getByRole('button', { name: 'Sign off' }).click()
      const dialog = page.getByRole('dialog')
      const scope = dialog.getByTestId('review-scope')
      for (const label of [
        'Direct workspace membership', 'Microsoft 365 group membership', 'Entra security group membership',
        'Nested group membership', 'Unique SharePoint permissions', 'Guest access', 'Business ownership assignments',
        'Technical ownership exceptions',
      ]) {
        await expect(scope.getByTestId('review-category').filter({ hasText: label })).toBeVisible()
      }
      // Not enforced here: said plainly, not shown as a control that passed.
      await expect(scope.getByTestId('review-category').filter({ hasText: 'Technical ownership exceptions' })).toContainText('Not applicable')
      // Nothing decided yet: it can't be signed off.
      const signOff = dialog.getByRole('button', { name: 'Sign off' })
      await expect(signOff).toBeDisabled()

      // What couldn't be read is an exception with what to do: acknowledged, never confirmed.
      const exceptions = scope.locator('[data-testid="review-category"][data-exception="true"]')
      const n = await exceptions.count()
      for (let i = 0; i < n; i++) {
        await expect(exceptions.nth(i)).toContainText('What to do:')
        await expect(exceptions.nth(i).getByText('Confirmed correct', { exact: true })).toHaveCount(0)
        await exceptions.nth(i).getByText('Acknowledge exception', { exact: true }).click()
      }
      const plain = scope.locator('[data-testid="review-category"][data-exception="false"]').filter({ has: page.getByText('Confirmed correct', { exact: true }) })
      const m = await plain.count()
      expect(m).toBeGreaterThan(0)
      for (let i = 0; i < m - 1; i++) await plain.nth(i).getByText('Confirmed correct', { exact: true }).click()
      await expect(signOff).toBeDisabled() // one still undecided
      // "Changes required" on a category can't be signed off as fine.
      await plain.nth(m - 1).getByText('Changes required', { exact: true }).click()
      await plain.nth(m - 1).getByRole('textbox').fill('Remove the two people who left the deal team.')
      await expect(dialog.getByTestId('review-needs-changes')).toBeVisible()
      await expect(signOff).toBeDisabled()
      await plain.nth(m - 1).getByText('Confirmed correct', { exact: true }).click()
      await expect(signOff).toBeEnabled()
      await page.screenshot({ path: `${SHOTS}/${theme}-access-review-decisions.png` })
      // Nothing is recorded by this test.
      await dialog.getByRole('button', { name: 'Cancel' }).click()
    })

    test('the administrator previews an ownership reconciliation; owners are not offered the page', async ({ page }) => {
      await openAs(page, GOV, theme, 'ownership-reconciliation')
      const admin = page.getByTestId('ownership-reconciliation-page')
      // Enforcement is off in this deployment, and the page says so.
      await expect(admin.getByTestId('ownership-config')).toContainText('Native ownership is not restricted in this deployment')
      await admin.getByTestId('ownership-search').fill('Cedar')
      const row = admin.getByTestId('ownership-row').filter({ hasText: 'FA-ProjectCedar-CONF' })
      await row.getByRole('button', { name: 'View and preview' }).click()
      const detail = admin.getByTestId('ownership-detail')
      for (const id of ['preview-existing', 'preview-business', 'preview-proposed', 'preview-membership', 'preview-impact',
        'preview-exceptions', 'preview-rollback', 'ownership-audit']) {
        await expect(detail.getByTestId(id)).toBeVisible()
      }
      await expect(detail.getByTestId('preview-business')).toContainText('(Primary)')
      await expect(detail.getByTestId('preview-impact')).toContainText('Nothing would change')
      // Nothing can be executed while the model is off: both actions are disabled, with the reason.
      await expect(detail.getByTestId('ownership-blocked')).toContainText('not restricted')
      await expect(detail.getByTestId('start-reconcile')).toBeDisabled()
      await expect(detail.getByTestId('start-rollback')).toBeDisabled()
      await detail.scrollIntoViewIfNeeded()
      await page.screenshot({ path: `${SHOTS}/${theme}-ownership-reconciliation.png`, fullPage: true })

      // The API refuses an owner who isn't an administrator, whatever the page shows.
      const preview = await page.request.get(`${API}/api/v1/workspaces/ws-cedar/ownership/preview`, { headers: { 'x-polaris-user': ELEANOR } })
      expect(preview.status()).toBe(403)
      const run = await page.request.post(`${API}/api/v1/workspaces/ws-cedar/ownership/reconcile`, { headers: { 'x-polaris-user': ELEANOR } })
      expect(run.status()).toBe(403)
    })

    test('the new pages stay usable at phone and tablet widths', async ({ page }) => {
      for (const [width, height] of [[390, 844], [768, 1024]] as const) {
        await page.setViewportSize({ width, height })
        for (const view of ['guest-access', 'approvals', 'my-requests', 'access-reviews']) {
          await openAs(page, ELEANOR, theme, view)
          await expect(page.locator('main').first()).toBeVisible()
          // Nothing pushes the page wider than the screen.
          const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
          expect(overflow, `${view} at ${width}px`).toBeLessThanOrEqual(1)
        }
        await openAs(page, ELEANOR, theme, 'manage-workspace')
        await page.getByRole('button', { name: /FA-ProjectCedar-CONF/ }).first().click()
        await page.getByTestId('workspace-guest-access').getByTestId('request-guest-access').click()
        const dialog = page.getByTestId('change-request-dialog')
        const box = (await dialog.boundingBox())!
        expect(box.x).toBeGreaterThanOrEqual(0)
        expect(box.x + box.width).toBeLessThanOrEqual(width + 1)
        await expect(dialog.getByTestId('submit-change-request')).toBeVisible()
        if (width === 390) await page.screenshot({ path: `${SHOTS}/${theme}-guest-request-390.png` })
        await dialog.getByRole('button', { name: 'Cancel' }).click()
      }
    })
  })
}
