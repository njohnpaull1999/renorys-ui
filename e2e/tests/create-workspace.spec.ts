import { expect, test, type Page, type Request } from '@playwright/test'

/** A fresh name each run: the database keeps earlier runs' workspaces, and a name in use is now refused before approval. */
const UNIQUE = `Northwind${Date.now().toString(36).replace(/[0-9]/g, (d) => 'abcdefghij'[Number(d)]).slice(-6)}`

/**
 * Drives the real UI in a real browser against a real API.
 *
 * The point of these tests is to prove something the unit suites cannot: that
 * the browser actually issues the API calls, that what the panel displays comes
 * from the service rather than from local state, and that the governed create
 * path completes end to end through the UI.
 */

const API_URL = process.env.API_URL ?? 'http://localhost:8000'

/** Records every request the page makes to the API, so the test can assert on
 *  what was actually sent rather than only on what was rendered. */
function recordApiCalls(page: Page): string[] {
  const calls: string[] = []
  page.on('request', (request: Request) => {
    const url = request.url()
    if (url.startsWith(API_URL)) {
      calls.push(`${request.method()} ${url.slice(API_URL.length)}`)
    }
  })
  return calls
}

/** Pick an option from the step's searchable dropdown (it opens on focus). */
async function choose(page: Page, name: string) {
  await expect(page.getByRole('combobox')).toBeVisible()
  const option = page.getByRole('option', { name, exact: true })
  await expect(option).toBeVisible()
  await option.click()
}

/** Narrow the dropdown by typing, then take the highlighted match with Enter. */
async function searchAndChoose(page: Page, query: string, expected: string) {
  const box = page.getByRole('combobox')
  await expect(box).toBeVisible()
  await box.fill(query)
  await expect(page.getByRole('option')).toHaveCount(1)
  await expect(page.getByRole('option', { name: expected, exact: true })).toBeVisible()
  await box.press('Enter')
}

/** As an ordinary requester: Create workspace (from their Home, or the menu) → Start. */
async function startWorkspaceRequest(page: Page) {
  await page.goto('/?view=create-workspace')
  await page.getByTestId('start-workspace-request').click()
}

async function answerText(page: Page, placeholder: string, value: string) {
  const field = page.getByPlaceholder(placeholder)
  await expect(field).toBeVisible()
  await field.fill(value)
  await field.press('Enter')
}

test.describe('dashboard', () => {
  // The tenant dashboard is the platform administrator's Home; everyone else
  // gets their personal Home (Section 10.1).
  test.beforeEach(async ({ page }) => {
    await page.route('**/api/v1/**', (route) =>
      route.continue({
        headers: { ...route.request().headers(), 'x-polaris-user': 'gov.admin@cloudaventa.onmicrosoft.com' },
      }),
    )
  })

  test('reads its data from the API, not the bundled sample data', async ({ page }) => {
    const calls = recordApiCalls(page)
    await page.goto('/')

    await expect(page.getByRole('heading', { level: 1, name: /Welcome to RENORYS/ })).toBeVisible()

    // The banner only renders when the app has no API configured or cannot
    // reach it. Its absence is the assertion that this is live data.
    await expect(page.getByText('Demo data')).toHaveCount(0)
    await expect(
      page.getByText('Cannot reach the governance service'),
    ).toHaveCount(0)

    await expect
      .poll(() => calls.filter((c) => c.includes('/api/v1/audit')).length, {
        message: 'Home should have fetched recent activity from the API',
      })
      .toBeGreaterThan(0)
    await expect
      .poll(() => calls.filter((c) => c.includes('/dashboard/metrics')).length, {
        message: 'the dashboard should have fetched metrics from the API',
      })
      .toBeGreaterThan(0)

    // Home: the capability tiles, honest about availability.
    await expect(page.getByTestId('feature-tiles').locator('[data-testid^="feature-"]')).toHaveCount(6)
    await expect(page.getByTestId('feature-document-generator')).toBeVisible()

    // The governance dashboard (formerly Workspaces > Overview) is on Home too.
    await expect(page.getByTestId('home-needs-attention')).toBeVisible()
    expect(calls.some((c) => c.includes('/api/v1/workspaces'))).toBeTruthy()
    expect(calls.some((c) => c.includes('/api/v1/migrations'))).toBeTruthy()
    expect(calls.some((c) => c.includes('/api/v1/governance/violations'))).toBeTruthy()
    // Recent workspaces lists the caller's own workspaces (Section 10.1), so a
    // platform administrator who owns none sees the panel without rows.
    await expect(page.getByTestId('home-recent-workspaces')).toBeVisible()
    await page.screenshot({ path: 'screenshots/01-dashboard.png', fullPage: true })
  })
})

test.describe('create a GADD deal site', () => {
  test('completes the governed create path through the UI', async ({ page }) => {
    const calls = recordApiCalls(page)
    await startWorkspaceRequest(page)

    // The type options come from the service's catalogue.
    await expect(
      page.getByText('What type of workspace are you setting up?'),
    ).toBeVisible()
    await choose(page, 'GADD Deal Site')

    await answerText(page, 'e.g. Project CloudAventa', `Project ${UNIQUE}`)

    // The guest question is hidden (NEXT_PUBLIC_EXTERNAL_GUESTS_QUESTION_ENABLED off):
    // a deal site allows "No", so that is the answer and the standard labels follow.
    await expect(page.getByText('Will external guests need access to this workspace?')).toHaveCount(0)

    // A GADD deal site permits only Confidential and Strictly Confidential.
    // If the UI were using a hardcoded list, Internal would be offered here.
    await expect(page.getByText(/sensitivity classification/i)).toBeVisible()
    await expect(page.getByRole('option', { name: 'Confidential', exact: true })).toBeVisible()
    await expect(page.getByRole('option', { name: 'Internal', exact: true })).toHaveCount(0)
    await choose(page, 'Confidential')

    // Asked for every type, with exactly these three answers.
    await expect(page.getByText('Will the workspace contain PII/GDPR information?')).toBeVisible()
    for (const answer of ['Yes', 'No', 'Do not know']) {
      await expect(page.getByRole('option', { name: answer, exact: true })).toBeVisible()
    }
    await choose(page, 'Yes')

    // The AI-ready question is hidden (NEXT_PUBLIC_AI_READY_QUESTION_ENABLED off);
    // the request answers "No" for it.
    await expect(page.getByText('Do you want to enable file archiving for this workspace?')).toBeVisible()
    await expect(page.getByText('Do you want to make this workspace AI-ready?')).toHaveCount(0)
    await page.getByRole('option', { name: /^Yes/ }).click()

    // Asked only because the service says this type requires it.
    await answerText(page, 'e.g. GADD-2026-0142', 'GADD-2026-0142')

    // The requester is the primary Business Owner without being asked; Edit nominates someone else.
    await expect(page.getByText('You are the primary Business Owner by default.', { exact: false })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Edit the primary Business Owner' })).toBeVisible()
    // The primary owner isn't offered again as secondary.
    await expect(page.getByText('A secondary Business Owner is required', { exact: false })).toBeVisible()
    await page.getByRole('combobox').fill('eleanor.vance@')
    await expect(page.getByRole('option')).toHaveCount(0)
    await page.getByRole('combobox').fill('')
    await searchAndChoose(page, 'amara.okafor@', 'Amara Okafor')
    await answerText(
      page,
      'e.g. Buy-side advisory mandate for a live transaction.',
      'Buy-side advisory mandate for a live transaction.',
    )

    // The governed name is composed server-side — the UI never builds it.
    await expect(page.getByText(`GA-Project${UNIQUE}-CONF`).first()).toBeVisible()
    await expect(
      page.getByText(`https://contoso.sharepoint.com/sites/ga-project${UNIQUE.toLowerCase()}-conf`),
    ).toBeVisible()
    await expect(page.getByText(`sg-GA-Project${UNIQUE}-CONF-Members`)).toBeVisible()

    // The policy verdict is the service's.
    await expect(page.getByText('Policy checks', { exact: true })).toBeVisible()
    await expect(page.getByText('Passed', { exact: true })).toBeVisible()
    await page.screenshot({ path: 'screenshots/02-collected.png', fullPage: true })

    const submitted = page.waitForResponse(
      (r) => r.url() === `${API_URL}/api/v1/workspaces` && r.request().method() === 'POST',
    )
    await page.getByRole('button', { name: 'Provision workspace' }).click()
    const { id: requestId } = await (await submitted).json()

    // Deal sites are gated: a second person must approve. There is no stand-in
    // button; the approver is notified and decides in Approvals.
    await expect(page.getByText(/Awaiting approval from/)).toBeVisible()
    await expect(page.getByRole('button', { name: /^Approve as/ })).toHaveCount(0)
    await page.screenshot({ path: 'screenshots/03-awaiting-approval.png', fullPage: true })

    // Both owners approve, in order: the requester as Primary first, then the Secondary.
    const primary = await page.request.post(`${API_URL}/api/v1/requests/${requestId}/approve`, {
      headers: { 'X-Polaris-User': 'eleanor.vance@cloudaventa.onmicrosoft.com' },
      data: {},
    })
    expect(primary.ok(), `${primary.status()} ${await primary.text()}`).toBeTruthy()
    // The approver is whoever is signed in (here the CI header identity); the
    // body names nobody.
    const approved = await page.request.post(`${API_URL}/api/v1/requests/${requestId}/approve`, {
      headers: { 'X-Polaris-User': 'amara.okafor@cloudaventa.onmicrosoft.com' },
      data: {},
    })
    expect(approved.ok(), `${approved.status()} ${await approved.text()}`).toBeTruthy()
    // Deal sites also need governance approval (GOVERNANCE_APPROVAL_TYPES). Administrators
    // aren't approvers by default: an explicit Workspace Approver for the request's division
    // (a different person from the first approver) gives it.
    if ((await approved.json()).status === 'Awaiting Approval') {
      const GOV = { 'X-Polaris-User': 'gov.admin@cloudaventa.onmicrosoft.com' }
      const admin = await page.request.post(`${API_URL}/api/v1/requests/${requestId}/approve`, { headers: GOV, data: {} })
      expect(admin.status(), 'an administrator is not a governance approver by default').toBe(403)
      const pending = (await (await page.request.get(`${API_URL}/api/v1/governance/approvals`, { headers: GOV })).json()) as {
        pending: { id: string; divisionCode: string }[]
      }
      const division = pending.pending.find((p) => p.id === requestId)!.divisionCode
      const users = await page.request.get(`${API_URL}/api/v1/identity/users?q=priya.nair`, { headers: GOV })
      const priya = ((await users.json()) as { items: { id: string }[] }).items[0].id
      const assigned = await page.request.post(`${API_URL}/api/v1/identity/assignments`, {
        headers: GOV,
        data: {
          roleId: 'builtin:workspace-approver',
          principals: [{ type: 'user', id: priya }],
          scope: `division:${division}`,
          justification: 'e2e: division approver for the deal-site governance approval',
        },
      })
      expect(assigned.ok(), `${assigned.status()} ${await assigned.text()}`).toBeTruthy()
      try {
        const governance = await page.request.post(`${API_URL}/api/v1/requests/${requestId}/approve`, {
          headers: { 'X-Polaris-User': 'priya.nair@cloudaventa.onmicrosoft.com' },
          data: {},
        })
        expect(governance.ok(), `${governance.status()} ${await governance.text()}`).toBeTruthy()
      } finally {
        const list = await page.request.get(`${API_URL}/api/v1/identity/assignments?principal=${priya}`, { headers: GOV })
        for (const a of (await list.json()) as { id: string; roleId: string; origin: string }[]) {
          if (a.roleId === 'builtin:workspace-approver' && a.origin === 'direct') {
            await page.request.delete(`${API_URL}/api/v1/identity/assignments/${a.id}?reason=e2e`, { headers: GOV })
          }
        }
      }
    }

    await expect(page.getByText('Workspace provisioned')).toBeVisible({
      timeout: 60_000,
    })
    await page.screenshot({ path: 'screenshots/04-provisioned.png', fullPage: true })

    // Provisioning steps came back from the request, with real detail lines.
    await expect(page.getByText('Reserving name and URL')).toBeVisible()
    await expect(page.getByText(/Registered deal GADD-2026-0142/)).toBeVisible()

    // The whole pipeline was exercised over HTTP.
    expect(calls.some((c) => c.startsWith('GET /api/v1/catalog/workspace-types'))).toBeTruthy()
    expect(calls.some((c) => c.startsWith('POST /api/v1/workspaces/preview'))).toBeTruthy()
    expect(calls.some((c) => c.startsWith('POST /api/v1/workspaces/policy-check'))).toBeTruthy()
    expect(calls.some((c) => c === 'POST /api/v1/workspaces')).toBeTruthy()
    // The approval itself is the approver's (made above, outside the page).
    expect(calls.some((c) => /GET \/api\/v1\/requests\/[^/]+$/.test(c))).toBeTruthy()

    // The workspace the conversation just created is in the tenant's inventory.
    const listed = await page.request.get(`${API_URL}/api/v1/workspaces`, {
      headers: { 'X-Polaris-User': 'gov.admin@cloudaventa.onmicrosoft.com' },
    })
    expect(JSON.stringify(await listed.json())).toContain(`Project ${UNIQUE}`)
    await page.screenshot({ path: 'screenshots/05-dashboard-after.png', fullPage: true })
  })

  test('blocks a policy violation before anything is submitted', async ({ page }) => {
    await startWorkspaceRequest(page)

    await choose(page, 'GADD Deal Site')
    // Too short for a governed name: the text box accepts it, policy doesn't.
    await answerText(page, 'e.g. Project CloudAventa', 'AB')
    await choose(page, 'Strictly Confidential') // no guest question while hidden
    await choose(page, 'No') // PII/GDPR (AI-ready isn't asked while hidden)
    await page.getByRole('option', { name: /^No/ }).click() // file archiving
    await answerText(page, 'e.g. GADD-2026-0142', 'GADD-2026-0999')
    await choose(page, 'Amara Okafor') // secondary (the requester is the primary)
    await answerText(
      page,
      'e.g. Buy-side advisory mandate for a live transaction.',
      'Testing the guardrail.',
    )

    await expect(page.getByText('Workspace names must be at least 3 characters.')).toBeVisible()
    await expect(page.getByText(/policy check\(s\) failing/)).toBeVisible()
    await expect(
      page.getByRole('button', { name: 'Provision workspace' }),
    ).toBeDisabled()

    await page.screenshot({ path: 'screenshots/06-policy-blocked.png', fullPage: true })

    // A blocking verdict must not be a dead end: every failing combination
    // here is reachable through options the UI itself offered, so there has to
    // be a way back that is not closing the window.
    await page.getByRole('button', { name: 'Start over' }).click()
    await expect(
      page.getByText('What type of workspace are you setting up?').last(),
    ).toBeVisible()
    await choose(page, 'Microsoft Team')
    await expect(page.getByPlaceholder('e.g. Project CloudAventa')).toBeVisible()
  })

  test('External Collaboration: labelled automatically, no domains or PII questions, EXT at the end', async ({ page }) => {
    await startWorkspaceRequest(page)

    // Choosing the template says at once what it means for sharing and PII.
    await choose(page, 'External Collaboration')
    await expect(page.getByText(/can be shared with existing guest users/).first()).toBeVisible()
    await expect(page.getByText(/Personal data \(PII\) cannot be stored in this site/).first()).toBeVisible()
    await answerText(page, 'e.g. Project CloudAventa', 'Partner Portal')
    await choose(page, 'Information Technology (IT)')

    // No guest, partner-domain (admin setting, off by default), label or PII question:
    // the template answers them (External Limited, existing guests, PII "No").
    await expect(page.getByText('Will external guests need access to this workspace?')).toHaveCount(0)
    await expect(page.getByText(/Which partner domains should be allowed/)).toHaveCount(0)
    await expect(page.getByText(/Sensitivity label:/)).toHaveCount(0)
    await expect(page.getByText('Will the workspace contain PII/GDPR information?')).toHaveCount(0)
    // The governed name: division, name, then EXT (like every other type).
    await expect(page.getByText(/IT-PartnerPortal-EXT/).first()).toBeVisible()

    // Straight to file archiving: AI-ready is hidden and recorded as "No",
    // so no ROT cleanup requirement appears either.
    await expect(page.getByText('Do you want to enable file archiving for this workspace?')).toBeVisible()
    await expect(page.getByText('Do you want to make this workspace AI-ready?')).toHaveCount(0)
    await expect(page.getByText('ROT cleanup', { exact: true })).toHaveCount(0)
    await page.screenshot({ path: 'screenshots/07-guests-ai-ready.png', fullPage: true })
  })
})
