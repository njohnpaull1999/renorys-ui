import { readFileSync } from 'node:fs'
import { expect, test, type APIRequestContext, type Page } from '@playwright/test'

/**
 * Terms of Use (approved designs, 20 Dec 2026; decisions 21 Dec 2026): a Service Administrator
 * publishes the Guest User Terms; a nominated Guest Sponsor approving a guest request is shown the
 * acceptance card (Accept & Approve disabled until ticked), accepts, and the acceptance is listed and
 * exported. Somebody who isn't a Service Administrator is refused. Retires the terms afterwards, so
 * the other specs see no terms (no acceptance is then asked).
 *
 * Also: the guest request page offers a CSV template with the supported column names.
 */

const GOV = 'gov.admin@cloudaventa.onmicrosoft.com'
const TOM = 'tom.beckett@cloudaventa.onmicrosoft.com'
const ELEANOR = 'eleanor.vance@cloudaventa.onmicrosoft.com'
const JAMES = 'james.whitfield@cloudaventa.onmicrosoft.com'
const PRIYA = 'priya.nair@cloudaventa.onmicrosoft.com'
const API = process.env.API_URL ?? 'http://localhost:8000'
const SHOTS = process.env.SHOTS_DIR ?? 'test-results/terms-of-use'
const as = (upn: string) => ({ 'x-polaris-user': upn })

async function asUser(page: Page, upn: string) {
  await page.unrouteAll({ behavior: 'ignoreErrors' })
  await page.route('**/api/v1/**', (route) => route.continue({ headers: { ...route.request().headers(), ...as(upn) } }))
}

async function openAs(page: Page, upn: string, view: string) {
  await page.addInitScript(() => localStorage.setItem('polaris-ui-theme', 'modern'))
  await asUser(page, upn)
  await page.goto(`/?view=${view}`)
}

async function userId(request: APIRequestContext, q: string): Promise<string> {
  const r = await request.get(`${API}/api/v1/identity/users?q=${q}`, { headers: as(GOV) })
  return ((await r.json()) as { items: { id: string }[] }).items[0].id
}

async function retire(request: APIRequestContext, template: string) {
  const r = await request.get(`${API}/api/v1/administration/terms/${template}`, { headers: as(TOM) })
  if (r.ok() && (await r.json()).current) {
    await request.post(`${API}/api/v1/administration/terms/${template}/retire`, {
      headers: as(TOM), data: { reason: 'e2e: withdrawn after the test.' },
    })
  }
}

test.describe.serial('Terms of Use', () => {
  test.skip(!!process.env.PRODUCTION, 'local demo identities only')

  test.beforeAll(async ({ request }) => {
    const data = { roles: [{ roleId: 'builtin:service-administrator', scope: 'tenant' }],
                   principals: [{ type: 'user', id: await userId(request, 'tom.beckett') }], justification: 'e2e: terms of use' }
    const appoint = await request.post(`${API}/api/v1/identity/assignments/batch`, { headers: as(GOV), data })
    expect([201, 409], await appoint.text()).toContain(appoint.status())
  })

  test.afterAll(async ({ request }) => {
    await retire(request, 'guest')
    await retire(request, 'workspace')
  })

  test('only a Service Administrator manages the terms', async ({ request }) => {
    expect((await request.get(`${API}/api/v1/administration/terms`, { headers: as(ELEANOR) })).status()).toBe(403)
    expect((await request.post(`${API}/api/v1/administration/terms/guest/publish`, {
      headers: as(ELEANOR), data: { reason: 'Not allowed to do this.' } })).status()).toBe(403)
    expect((await request.get(`${API}/api/v1/administration/terms-acceptances`, { headers: as(ELEANOR) })).status()).toBe(403)
    expect((await request.get(`${API}/api/v1/administration/terms`, { headers: as(TOM) })).status()).toBe(200)
  })

  test('a Service Administrator writes, previews and publishes the Guest User Terms', async ({ page }) => {
    await openAs(page, TOM, 'terms-of-use')
    await expect(page.getByTestId('terms-of-use')).toBeVisible()
    await page.getByTestId('terms-tab-guest').click()
    const editor = page.getByTestId('terms-editor-guest')
    await expect(editor).toBeVisible()
    await editor.getByTestId('terms-title-input').fill('Guest Sponsor Responsibilities')
    const body = editor.getByTestId('terms-editor-body')
    await body.click()
    await page.keyboard.press('Control+A')
    await page.keyboard.type('As sponsor of {{guest.name}} you review their access before every renewal.')
    await editor.getByTestId('terms-save-draft').click()
    await expect(editor.getByRole('status')).toHaveText('Draft saved.')

    await editor.getByTestId('terms-preview').click()
    const preview = page.getByTestId('terms-card')
    await expect(preview.getByTestId('terms-body')).toContainText('As sponsor of Example Guest')
    await expect(preview.getByTestId('terms-accept')).toBeDisabled()
    await page.screenshot({ path: `${SHOTS}/preview.png` })
    await preview.getByTestId('terms-decline').click()

    // Earlier local runs leave retired versions: the new one is next, at the top, and Published.
    const label = (await editor.getByTestId('terms-publish').textContent()) ?? ''
    const next = label.replace(/\D/g, '')
    await editor.getByTestId('terms-publish').click()
    await page.getByTestId('terms-reason').fill('Initial Guest User Terms for sponsors.')
    await page.getByTestId('terms-reason-confirm').click()
    const top = editor.getByTestId('terms-versions').getByRole('row').nth(1)
    await expect(top.getByRole('cell').first()).toHaveText(next)
    await expect(top).toContainText('Published')
    await page.screenshot({ path: `${SHOTS}/published.png`, fullPage: true })
  })

  test('a nominated sponsor accepts the terms when approving a guest request', async ({ page, request }) => {
    const email = `terms.${Date.now()}@partner-e2e.example`
    const created = await request.post(`${API}/api/v1/guest-requests`, {
      headers: as(ELEANOR),
      data: {
        guests: [{ key: '0', firstName: 'Tess', lastName: 'Rowe', email, organisation: 'Partner LLP',
                   primarySponsor: JAMES, secondarySponsor: PRIYA }],
        justification: 'External auditors for the year-end engagement.',
      },
    })
    expect(created.status(), await created.text()).toBe(201)

    await openAs(page, JAMES, 'approvals')
    const card = page.getByTestId('pending-approvals').getByTestId('guest-request-approval').filter({ hasText: email })
      .getByTestId('guest-request-card')
    await card.getByTestId('guest-request-approve').click()
    const terms = page.getByTestId('terms-card')
    await expect(terms.getByTestId('terms-title')).toHaveText('Guest Sponsor Responsibilities')
    await expect(terms.getByTestId('terms-body')).toContainText('As sponsor of Tess Rowe')
    await expect(terms.getByTestId('terms-version')).toContainText('Version')
    await expect(terms.getByTestId('terms-accept')).toBeDisabled()
    await page.screenshot({ path: `${SHOTS}/acceptance-card.png` })
    await terms.getByTestId('terms-accept-check').click()
    await terms.getByTestId('terms-accept').click()
    await expect(terms).toHaveCount(0)
    await expect(page.getByTestId('pending-approvals').getByTestId('guest-request-approval').filter({ hasText: email })).toHaveCount(0)

    // Recorded once, for James, and listed for the administrator.
    const rows = await request.get(`${API}/api/v1/administration/terms-acceptances?template=guest&q=${encodeURIComponent(email)}`,
      { headers: as(TOM) })
    const items = ((await rows.json()) as { items: { upn: string; context: string }[] }).items
    expect(items.map((r) => [r.upn, r.context])).toEqual([[JAMES, 'guest creation']])

    await asUser(page, TOM)
    await page.goto('/?view=terms-of-use')
    await page.getByTestId('terms-tab-acceptances').click()
    await page.getByTestId('terms-acceptances-q').fill(email)
    await page.getByRole('button', { name: 'Filter' }).click()
    await expect(page.getByTestId('terms-acceptance-row')).toHaveCount(1)
    const download = page.waitForEvent('download')
    await page.getByTestId('terms-acceptances-csv').click()
    const csv = readFileSync(await (await download).path(), 'utf-8')
    expect(csv.split(/\r?\n/)[0]).toBe('at,name,upn,role,template,version,workspaceName,guest,requestId,context')
    expect(csv).toContain(JAMES)
  })

  test('the guest request page offers a CSV template with the supported columns', async ({ page }) => {
    await openAs(page, ELEANOR, 'renspace')
    await page.getByTestId('renspace-ask-guest').click()
    const form = page.getByTestId('guest-request-page')
    const download = page.waitForEvent('download')
    await form.getByTestId('guest-csv-template').click()
    const file = await download
    expect(file.suggestedFilename()).toBe('guest-upload-template.csv')
    expect(readFileSync(await file.path(), 'utf-8').trim()).toBe('Email,First name,Last name,Organisation')
  })
})
