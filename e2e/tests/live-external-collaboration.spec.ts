import { expect, test, type Page, type Response } from '@playwright/test'

/**
 * LIVE: creates a real External Collaboration workspace in the tenant behind
 * a deployed API, through the real UI, and records what was applied.
 *
 * Opt-in only. It submits, approves and provisions, so it creates a Microsoft
 * 365 group, site and two security groups that the API cannot delete once the
 * run completes. It is skipped unless both are set:
 *
 *   LIVE_PROVISION=1
 *   LIVE_API_URL=https://…            (the API the local frontend points at)
 *
 * and the frontend at WEB_URL must be running with NEXT_PUBLIC_POLARIS_API_URL
 * set to that API and NEXT_PUBLIC_POLARIS_DEV_USER set to a tenant user (the
 * requester and primary owner). LIVE_SECONDARY_OWNER is the second owner, who
 * approves through the demo button.
 */

const API = process.env.LIVE_API_URL ?? ''
const SECONDARY = process.env.LIVE_SECONDARY_OWNER ?? ''
const AI_READY = process.env.LIVE_AI_READY ?? 'No'
const DIVISION = process.env.LIVE_DIVISION ?? 'Information Technology (IT)'

test.skip(
  process.env.LIVE_PROVISION !== '1' || !API || !SECONDARY,
  'Live provisioning not requested (set LIVE_PROVISION=1, LIVE_API_URL, LIVE_SECONDARY_OWNER)',
)

// A real run waits on Teams/site creation, labelling and the site design.
test.setTimeout(30 * 60_000)

async function choose(page: Page, name: string) {
  await expect(page.getByRole('combobox')).toBeVisible()
  const option = page.getByRole('option', { name, exact: true })
  await expect(option).toBeVisible()
  await option.click()
}

async function answerText(page: Page, placeholder: string, value: string) {
  const field = page.getByPlaceholder(placeholder)
  await expect(field).toBeVisible()
  await field.fill(value)
  await field.press('Enter')
}

test('provisions an External Collaboration workspace end to end', async ({ page }) => {
  const stamp = new Date().toISOString().slice(5, 16).replace(/[-T:]/g, '')
  const name = `E2E Partner ${stamp}`
  let requestId = ''

  page.on('response', async (response: Response) => {
    const url = response.url()
    if (url === `${API}/api/v1/workspaces` && response.request().method() === 'POST') {
      try {
        requestId = (await response.json()).id ?? ''
      } catch {
        /* body already consumed */
      }
    }
  })

  await page.goto('/')
  await page.getByTestId('command-create-workspace').click()

  await expect(page.getByText('What type of workspace are you setting up?')).toBeVisible()
  await choose(page, 'External Collaboration')
  await answerText(page, 'e.g. Project CloudAventa', name)
  await choose(page, DIVISION)

  // External Collaboration always has guests, is labelled External Limited and may
  // not hold PII, so the template answers those. The guest question is asked only when
  // NEXT_PUBLIC_EXTERNAL_GUESTS_QUESTION_ENABLED is on (then only "Yes" is offered);
  // partner domains only when Settings → "Ask for partner domains" is on.
  const guests = page.getByText('Will external guests need access to this workspace?')
  const domains = page.getByPlaceholder('e.g. partner.com, advisers.co.uk')
  const next = page
    .getByText('Do you want to make this workspace AI-ready?')
    .or(page.getByText('Do you want to enable file archiving for this workspace?'))
  await expect(guests.or(domains).or(next)).toBeVisible()
  if (await guests.isVisible()) {
    await expect(page.getByRole('option', { name: 'No', exact: true })).toHaveCount(0)
    await page.getByRole('option', { name: /^Yes/ }).click()
  }
  if (await domains.isVisible()) await answerText(page, 'e.g. partner.com, advisers.co.uk', 'partner.example.com')
  await expect(page.getByText('Will the workspace contain PII/GDPR information?')).toHaveCount(0)

  // AI-ready is asked only when NEXT_PUBLIC_AI_READY_QUESTION_ENABLED is on.
  const aiReady = page.getByText('Do you want to make this workspace AI-ready?')
  const archiving = page.getByText('Do you want to enable file archiving for this workspace?')
  await expect(aiReady.or(archiving)).toBeVisible()
  if (await aiReady.isVisible()) await page.getByRole('option', { name: new RegExp(`^${AI_READY}`) }).click()
  await expect(archiving).toBeVisible()
  await page.getByRole('option', { name: /^Yes/ }).click()

  const people = page.getByRole('combobox')
  await expect(people).toBeVisible()
  await people.fill(SECONDARY.split('@')[0])
  await expect(page.getByRole('option')).toHaveCount(1)
  await people.press('Enter')
  await answerText(
    page,
    'e.g. Buy-side advisory mandate for a live transaction.',
    'End-to-end test of the External Collaboration template.',
  )

  await expect(page.getByText('Policy checks', { exact: true })).toBeVisible()
  await expect(page.getByText('All policy checks passed.')).toBeVisible()
  await page.screenshot({ path: 'screenshots/live-ext-01-collected.png', fullPage: true })

  await page.getByRole('button', { name: 'Provision workspace' }).click()

  // External Collaboration is approval-gated.
  await expect(page.getByText(/Awaiting approval from/)).toBeVisible()
  await page.screenshot({ path: 'screenshots/live-ext-02-awaiting-approval.png', fullPage: true })
  // The secondary owner approves (as Approvals would); the conversation follows on its own.
  const approved = await page.request.post(`${API}/api/v1/requests/${requestId}/approve`, {
    headers: { 'X-Polaris-User': SECONDARY },
    data: {},
  })
  expect(approved.ok()).toBeTruthy()
  // External Collaboration also needs governance approval: a governance
  // administrator (LIVE_GOVERNANCE_ADMIN) gives it as a different person.
  if ((await approved.json()).status === 'Awaiting Approval') {
    const admin = process.env.LIVE_GOVERNANCE_ADMIN
    expect(admin, 'Set LIVE_GOVERNANCE_ADMIN to a governance administrator').toBeTruthy()
    const governance = await page.request.post(`${API}/api/v1/requests/${requestId}/approve`, {
      headers: { 'X-Polaris-User': admin as string },
      data: {},
    })
    expect(governance.ok()).toBeTruthy()
  }

  await expect(page.getByText(/^(Workspace provisioned|Provisioning failed)$/)).toBeVisible({
    timeout: 28 * 60_000,
  })
  await page.screenshot({ path: 'screenshots/live-ext-03-result.png', fullPage: true })

  // Report the outcome from the API itself, not the page.
  const result = await page.request.get(`${API}/api/v1/requests/${requestId}`)
  const body = await result.json()
  console.log(`REQUEST ${requestId} status=${body.status} workspace=${body.workspaceId}`)
  for (const step of body.steps ?? []) {
    console.log(`STEP ${step.key} | ${step.status} | ${step.detail ?? ''}`)
  }
  if (body.error) console.log(`ERROR ${body.error}`)

  expect(body.status).toBe('Completed')
  await expect(page.getByTestId('provisioned-site-url')).toBeVisible()
})
