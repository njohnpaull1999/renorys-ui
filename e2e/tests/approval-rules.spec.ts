import { expect, test, type APIRequestContext, type Page } from '@playwright/test'

/**
 * Independent approval and Override Approval, the same for Guest Creation and Workspace Creation
 * (both themes for the screens that differ):
 *
 * - A requester who is a nominated sponsor or Business Owner records their own approval ("Record my
 *   approval"); the request keeps waiting, and the outstanding approval says from whom.
 * - A Service Administrator approves by override from All Requests with a mandatory justification;
 *   the history shows "Approved by Override". (Override is on by default outside production.)
 */

const API = process.env.API_URL ?? 'http://localhost:8000'
const GOV = 'gov.admin@cloudaventa.onmicrosoft.com'
const ELEANOR = 'eleanor.vance@cloudaventa.onmicrosoft.com'
const JAMES = 'james.whitfield@cloudaventa.onmicrosoft.com'
const SHOTS = 'test-results/approval-rules'
const WHY = 'Demonstration of the approval rules for the board.'
const headers = (upn: string) => ({ 'x-polaris-user': upn })

async function as(page: Page, upn: string, theme: 'modern' | 'classic' = 'modern') {
  await page.addInitScript((t) => localStorage.setItem('polaris-ui-theme', t), theme)
  await page.route('**/api/v1/**', (route) => route.continue({ headers: { ...route.request().headers(), ...headers(upn) } }))
}

async function guestRequest(request: APIRequestContext): Promise<string> {
  const r = await request.post(`${API}/api/v1/guest-requests`, {
    headers: headers(ELEANOR),
    data: {
      justification: 'Approval rules end-to-end check of a guest creation request.',
      guests: [{ key: '0', firstName: 'Ada', lastName: 'Rules', email: `e2e.rules.${Date.now()}@partner-example.com`,
                 organisation: 'Partner Example', primarySponsor: ELEANOR, secondarySponsor: JAMES }],
    },
  })
  expect(r.status(), await r.text()).toBe(201)
  return ((await r.json()) as { id: string }).id
}

let lastWorkspace = ''

async function workspaceRequest(request: APIRequestContext): Promise<string> {
  lastWorkspace = `Rules ${Date.now()}`
  const r = await request.post(`${API}/api/v1/workspaces`, {
    headers: headers(ELEANOR),
    data: {
      workspaceType: 'GADD Deal Site', name: lastWorkspace, divisionCode: 'GA', sensitivity: 'Confidential',
      primaryOwner: ELEANOR, secondaryOwner: JAMES, dealCode: 'GADD-2026-0142', justification: 'Approval rules check.',
      personalData: 'No', aiReady: false, fileArchiving: true,
    },
  })
  expect(r.status(), await r.text()).toBe(202)
  const body = (await r.json()) as { id: string; status: string }
  expect(body.status).toBe('Awaiting Approval')
  return body.id
}

test.describe.serial('Independent approval and Override Approval', () => {
  test('guest: the requester sponsor records their approval, which is not enough', async ({ page, request }) => {
    const rid = await guestRequest(request)
    await as(page, ELEANOR)
    await page.goto('/?view=approvals')
    const card = page.getByTestId('guest-request-approval').filter({ hasText: 'Ada Rules' }).last().getByTestId('guest-request-card')
    await expect(card.getByTestId('guest-request-self-approve')).toBeVisible()
    await card.getByTestId('guest-request-self-approve').click()
    await expect(card.getByTestId('outstanding-approvals')).toContainText('isn’t enough on its own')
    await page.screenshot({ path: `${SHOTS}/guest-own-approval.png`, fullPage: true })
    const after = await (await request.get(`${API}/api/v1/guest-requests/${rid}`, { headers: headers(ELEANOR) })).json()
    expect(after.status).toBe('Awaiting Approval')
    expect(after.stages[0].requesterApproval.by).toBe(ELEANOR)
  })

  test('workspace: the requester owner records their approval, which is not enough', async ({ page, request }) => {
    const rid = await workspaceRequest(request)
    await as(page, ELEANOR, 'classic')
    await page.goto('/?view=approvals')
    const card = page.getByTestId('approval-card').filter({ hasText: lastWorkspace })
    await expect(card.getByTestId('approval-approve')).toHaveText(/Record my approval/)
    await card.getByTestId('approval-approve').click()
    await expect
      .poll(async () => (await (await request.get(`${API}/api/v1/requests/${rid}`, { headers: headers(ELEANOR) })).json()).status)
      .toBe('Awaiting Approval')
    await page.screenshot({ path: `${SHOTS}/workspace-own-approval.png`, fullPage: true })
  })

  for (const family of ['guest', 'workspace'] as const) {
    test(`${family}: a Service Administrator approves by override from All Requests`, async ({ page, request }) => {
      const rid = family === 'guest' ? await guestRequest(request) : await workspaceRequest(request)
      await as(page, GOV)
      await page.goto('/?view=all-requests')
      await page.getByLabel('Search requests').fill(rid)
      await page.getByTestId('request-row').filter({ hasText: rid }).getByTestId('request-open').click()
      const detail = page.getByTestId('request-detail')
      await expect(detail.getByTestId('request-outstanding')).toBeVisible()
      await detail.getByTestId('override-open').click()
      const dialog = page.getByTestId('override-dialog')
      await dialog.getByTestId('override-justification').fill('short')
      await expect(dialog.getByTestId('override-confirm')).toBeDisabled()
      await dialog.getByTestId('override-justification').fill(WHY)
      await page.screenshot({ path: `${SHOTS}/${family}-override-dialog.png` })
      await dialog.getByTestId('override-confirm').click()
      await expect(detail.getByTestId('request-decisions')).toContainText('Approved by Override')
      await expect(detail.getByTestId('request-audit')).toContainText('override')
      await page.screenshot({ path: `${SHOTS}/${family}-override-done.png`, fullPage: true })
    })
  }
})
