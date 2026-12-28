import { expect, test, type APIRequestContext, type Page } from '@playwright/test'

/**
 * Independent approval and Override Approval, the same for Guest Creation and Workspace Creation
 * (both themes for the screens that differ):
 *
 * - Both nominated sponsors or Business Owners approve, the requester too when nominated, in either
 *   order; the request completes only once both have, and the outstanding approval says from whom.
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
  test('guest: the requester, a nominated sponsor, approves; the request completes only when the other sponsor has', async ({ page, request }) => {
    const rid = await guestRequest(request)
    await as(page, ELEANOR)
    await page.goto('/?view=approvals')
    const card = page.getByTestId('guest-request-approval').filter({ hasText: 'Ada Rules' }).last().getByTestId('guest-request-card')
    await expect(card.getByTestId('guest-request-approve')).toBeEnabled()
    await card.getByTestId('guest-request-approve').click()
    await expect
      .poll(async () => (await (await request.get(`${API}/api/v1/guest-requests/${rid}`, { headers: headers(ELEANOR) })).json()).stages[0].decidedBy)
      .toBe(ELEANOR)
    const half = await (await request.get(`${API}/api/v1/guest-requests/${rid}`, { headers: headers(ELEANOR) })).json()
    expect(half.status).toBe('Awaiting Approval')
    expect(half.outstanding.map((o: { who: string[] }) => o.who)).toEqual([[JAMES]])
    await page.screenshot({ path: `${SHOTS}/guest-requester-approved.png`, fullPage: true })
    // The Secondary sponsor has the task, accepts, and the request completes.
    const tasks = await (await request.get(`${API}/api/v1/guest-requests/approvals`, { headers: headers(JAMES) })).json()
    expect(tasks.items.map((r: { id: string }) => r.id)).toContain(rid)
    const done = await request.post(`${API}/api/v1/guest-requests/${rid}/approve`, { headers: headers(JAMES), data: {} })
    expect(done.status(), await done.text()).toBe(200)
    expect((await done.json()).status).not.toBe('Awaiting Approval')
  })

  test('workspace: the requester, a nominated Business Owner, approves; the other owner completes it', async ({ page, request }) => {
    const rid = await workspaceRequest(request)
    await as(page, ELEANOR, 'classic')
    await page.goto('/?view=approvals')
    const card = page.getByTestId('approval-card').filter({ hasText: lastWorkspace })
    await expect(card.getByTestId('approval-approve')).toHaveText(/Approve/)
    await card.getByTestId('approval-approve').click()
    await expect
      .poll(async () => (await (await request.get(`${API}/api/v1/governance/approvals`, { headers: headers(JAMES) })).json())
        .pending.find((p: { id: string }) => p.id === rid)?.canDecide)
      .toBe(true)
    expect((await (await request.get(`${API}/api/v1/requests/${rid}`, { headers: headers(ELEANOR) })).json()).status).toBe('Awaiting Approval')
    await page.screenshot({ path: `${SHOTS}/workspace-requester-approved.png`, fullPage: true })
    const done = await request.post(`${API}/api/v1/requests/${rid}/approve`, { headers: headers(JAMES), data: {} })
    expect(done.status(), await done.text()).toBe(200)
    expect((await done.json()).status).not.toBe('Awaiting Approval')
  })

  test('governance approval is chosen per workspace template by a Service Administrator (none by default)', async ({ page, request }) => {
    const url = `${API}/api/v1/governance/governance-approval-templates`
    const view = (await (await request.get(url, { headers: headers(GOV) })).json()) as {
      templates: { template: string; governanceApproval: boolean }[]
      canChange: boolean
    }
    expect(view.canChange).toBe(true)
    expect(view.templates.map((t) => t.template)).toContain('GADD Deal Site')
    expect(view.templates.filter((t) => t.governanceApproval)).toEqual([])
    // A non-administrator can't change it; a reason is required.
    expect((await request.put(url, { headers: headers(ELEANOR), data: { templates: ['GADD Deal Site'], reason: 'Division check for deals.' } })).status()).toBe(403)
    expect((await request.put(url, { headers: headers(GOV), data: { templates: ['GADD Deal Site'], reason: 'short' } })).status()).toBe(422)
    await as(page, GOV)
    await page.goto('/?view=settings&section=workspace-requests')
    const row = page.getByTestId('setting-governance-templates')
    await expect(row).toBeVisible()
    await expect(row.getByRole('button', { name: 'GADD Deal Site' })).toHaveAttribute('aria-pressed', 'false')
    await page.screenshot({ path: `${SHOTS}/governance-templates-setting.png` })
  })

  for (const family of ['guest', 'workspace'] as const) {
    test(`${family}: a Service Administrator approves by override from All Requests`, async ({ page, request }) => {
      const rid = family === 'guest' ? await guestRequest(request) : await workspaceRequest(request)
      await as(page, GOV)
      await page.goto('/?view=all-requests')
      await page.getByLabel('Search requests').fill(rid)
      await page.getByTestId('request-row').filter({ hasText: rid }).getByTestId('request-open').click()
      const detail = page.getByTestId('request-detail')
      // The stage and who it waits for, as everywhere else: the Primary first.
      await expect(detail.getByTestId('request-approval-progress')).toBeVisible()
      await expect(detail.getByTestId('request-approval-progress').getByTestId('approval-stage')).toHaveText('Awaiting Primary Approval')
      await detail.getByTestId('override-open').click()
      const dialog = page.getByTestId('override-dialog')
      await dialog.getByTestId('override-justification').fill('short')
      await expect(dialog.getByTestId('override-confirm')).toBeDisabled()
      await dialog.getByTestId('override-justification').fill(WHY)
      await page.screenshot({ path: `${SHOTS}/${family}-override-dialog.png` })
      await dialog.getByTestId('override-confirm').click()
      await expect(detail.getByTestId('request-decisions')).toContainText('Approved by Override')
      // Service Administrators see the override for what it was; the people involved see it approved.
      await expect(detail.getByTestId('request-override')).toContainText(WHY)
      await expect(detail.getByTestId('request-audit')).toContainText('override')
      await page.screenshot({ path: `${SHOTS}/${family}-override-done.png`, fullPage: true })
    })
  }

  test('guest sponsor change: both nominated sponsors approve from their tasks, then the sponsors change', async ({ page, request }) => {
    const TOM = 'tom.beckett@cloudaventa.onmicrosoft.com'
    const PRIYA = 'priya.nair@cloudaventa.onmicrosoft.com'
    // A guest sponsored by Eleanor and James (approved by both).
    const rid = await guestRequest(request)
    for (const who of [ELEANOR, JAMES]) {
      const r = await request.post(`${API}/api/v1/guest-requests/${rid}/approve`, { headers: headers(who), data: {} })
      expect(r.status(), await r.text()).toBe(200)
    }
    const req = await (await request.get(`${API}/api/v1/guest-requests/${rid}`, { headers: headers(ELEANOR) })).json()
    const email = req.guests[0].email as string
    const list = await (await request.get(`${API}/api/v1/guests?scope=all&q=${encodeURIComponent(email)}`, { headers: headers(GOV) })).json()
    const guest = list.items.find((g: { email: string }) => g.email === email)
    // James nominates Priya (Primary) and Tom (Secondary).
    const asked = await request.post(`${API}/api/v1/guests/${guest.id}/sponsors`, {
      headers: headers(JAMES), data: { primary: PRIYA, secondary: TOM, reason: 'James is leaving the engagement.' },
    })
    expect(asked.status(), await asked.text()).toBe(200)
    const change = (await asked.json()).sponsorChange
    expect(change.status).toBe('Awaiting Approval')
    // Priya approves from My Tasks → Approvals.
    await as(page, PRIYA)
    await page.goto('/?view=approvals')
    const card = page.getByTestId('sponsor-change-approval').filter({ hasText: email }).first()
    await expect(card.getByTestId('sponsor-change-approve')).toBeVisible()
    await page.screenshot({ path: `${SHOTS}/sponsor-change-task.png`, fullPage: true })
    await card.getByTestId('sponsor-change-approve').click()
    await expect
      .poll(async () => (await (await request.get(`${API}/api/v1/guest-sponsor-changes/${change.id}`, { headers: headers(JAMES) })).json()).waitingOn)
      .toEqual([TOM])
    let g = await (await request.get(`${API}/api/v1/guests/${guest.id}`, { headers: headers(GOV) })).json()
    expect([g.primarySponsor, g.secondarySponsor]).toEqual([ELEANOR, JAMES])
    const done = await request.post(`${API}/api/v1/guest-sponsor-changes/${change.id}/approve`, { headers: headers(TOM), data: {} })
    expect((await done.json()).status).toBe('Completed')
    g = await (await request.get(`${API}/api/v1/guests/${guest.id}`, { headers: headers(GOV) })).json()
    expect([g.primarySponsor, g.secondarySponsor]).toEqual([PRIYA, TOM])
  })

  test('Approvals: one pending list with categories, counters that match it, completed below', async ({ page, request }) => {
    const guestId = await guestRequest(request) // James is the Secondary sponsor
    const wsId = await workspaceRequest(request) // James is the Secondary Business Owner
    // Sequential: neither is James's task until Eleanor, the Primary, has approved.
    const early = (await (await request.get(`${API}/api/v1/governance/approvals`, { headers: headers(JAMES) })).json()) as { pending: { id: string }[] }
    expect(early.pending.map((p) => p.id)).not.toContain(wsId)
    for (const [path, body] of [[`guest-requests/${guestId}`, { comment: 'Primary approval, end-to-end check.' }],
                                [`requests/${wsId}`, { comment: 'Primary approval, end-to-end check.' }]] as const) {
      const ok = await request.post(`${API}/api/v1/${path}/approve`, { headers: headers(ELEANOR), data: body })
      expect(ok.status(), await ok.text()).toBe(200)
    }
    await as(page, JAMES)
    await page.goto('/?view=approvals')
    const list = page.getByTestId('pending-approvals')
    const entries = list.getByTestId('pending-approval')
    await expect(entries.filter({ hasText: lastWorkspace })).toHaveCount(1)
    await expect(entries.filter({ hasText: lastWorkspace }).getByTestId('approval-category')).toHaveText('Workspace Creation')
    await expect(entries.filter({ has: page.getByTestId('guest-request-card') }).first().getByTestId('approval-category')).toHaveText('Guest User Creation')
    const n = await entries.count()
    await expect(page.getByTestId('approvals-awaiting')).toContainText(String(n))
    const decidable = await entries.evaluateAll((els) => els.length)
    expect(decidable).toBe(n)
    await expect(page.getByTestId('approvals-can-decide')).not.toContainText(/^\D*0\D*$/)
    // Completed decisions, when there are any, come after every pending approval.
    const completed = page.getByTestId('completed-approvals')
    if (await completed.count()) {
      const pendingBox = await list.boundingBox()
      const completedBox = await completed.boundingBox()
      expect(completedBox!.y).toBeGreaterThan(pendingBox!.y + pendingBox!.height - 1)
    }
    await page.screenshot({ path: `${SHOTS}/approvals-consolidated.png`, fullPage: true })
    // Leave nothing waiting on James from this test.
    for (const [path, id] of [['guest-requests', guestId], ['requests', wsId]] as const) {
      await request.post(`${API}/api/v1/${path}/${id}/reject`, { headers: headers(JAMES), data: path === 'requests' ? { comment: 'End-to-end check.' } : { text: 'End-to-end check.' } })
    }
  })

  // UAT, 22 Dec: a decision made elsewhere (another session, another approver) leaves the open list and
  // the Approvals count without a manual refresh: the notification bell's poll reports the change.
  for (const theme of ['modern', 'classic']) {
    test(`a decision made elsewhere leaves the list and the counts without a refresh (${theme})`, async ({ page, request }) => {
      test.setTimeout(180_000)
      await page.addInitScript((t) => localStorage.setItem('polaris-ui-theme', t), theme)
      const wsId = await workspaceRequest(request)
      const ok = await request.post(`${API}/api/v1/requests/${wsId}/approve`, { headers: headers(ELEANOR), data: { comment: 'Primary approval, end-to-end check.' } })
      expect(ok.status(), await ok.text()).toBe(200)
      await as(page, JAMES)
      await page.goto('/?view=approvals')
      const mine = page.getByTestId('pending-approvals').getByTestId('pending-approval').filter({ hasText: lastWorkspace })
      await expect(mine).toHaveCount(1)
      const tab = page.getByRole('tab', { name: /^Approvals/ })
      const count = async () => Number((await tab.innerText()).replace(/\D+/g, '') || '0')
      await expect.poll(count).toBeGreaterThan(0)
      const before = await count()

      // Decided outside this browser.
      const done = await request.post(`${API}/api/v1/requests/${wsId}/reject`, { headers: headers(JAMES), data: { comment: 'End-to-end check.' } })
      expect(done.status(), await done.text()).toBe(200)

      // No reload, no click: within the bell's next poll (60 s) the item and its count are gone.
      await expect(mine).toHaveCount(0, { timeout: 90_000 })
      await expect.poll(count, { timeout: 15_000 }).toBe(before - 1)
    })
  }
})
