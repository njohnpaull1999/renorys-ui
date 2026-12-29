import { expect, test, type APIRequestContext, type Page } from '@playwright/test'

/**
 * Customer Branding and Email Templates (approved UI designs, 20 Dec 2026): a Service
 * Administrator configures the branding (contrast check, PNG logo) and customises one email
 * template, previews it (HTML and plain text) and restores it. Someone who isn't a Service
 * Administrator is refused. Email is off locally, so Send test email is unavailable and says why.
 * Restores the default branding and template afterwards.
 */

const GOV = 'gov.admin@cloudaventa.onmicrosoft.com'
const TOM = 'tom.beckett@cloudaventa.onmicrosoft.com'
const ELEANOR = 'eleanor.vance@cloudaventa.onmicrosoft.com'
const API = process.env.API_URL ?? 'http://localhost:8000'
const SHOTS = process.env.SHOTS_DIR ?? 'test-results/branding-email-templates'
const as = (upn: string) => ({ 'x-polaris-user': upn })
// A 1 × 1 PNG.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkqPhfDwAEhQHAc9hP3QAAAABJRU5ErkJggg==',
  'base64',
)

async function openAs(page: Page, upn: string, theme: 'modern' | 'classic', view: string) {
  await page.addInitScript((t) => localStorage.setItem('polaris-ui-theme', t), theme)
  await page.route('**/api/v1/**', (route) => route.continue({ headers: { ...route.request().headers(), ...as(upn) } }))
  await page.goto(`/?view=${view}`)
}

async function userId(request: APIRequestContext, q: string): Promise<string> {
  const r = await request.get(`${API}/api/v1/identity/users?q=${q}`, { headers: as(GOV) })
  return ((await r.json()) as { items: { id: string }[] }).items[0].id
}

test.describe.serial('Customer Branding and Email Templates', () => {
  test.skip(!!process.env.PRODUCTION, 'local demo identities only')

  test.beforeAll(async ({ request }) => {
    // Tom is appointed by the licensing administrator (gov.admin locally; nobody appoints themselves).
    const data = { roles: [{ roleId: 'builtin:service-administrator', scope: 'tenant' }],
                   principals: [{ type: 'user', id: await userId(request, 'tom.beckett') }], justification: 'e2e: branding' }
    const appoint = await request.post(`${API}/api/v1/identity/assignments/batch`, { headers: as(GOV), data })
    expect([201, 409], await appoint.text()).toContain(appoint.status())
  })

  test.afterAll(async ({ request }) => {
    await request.delete(`${API}/api/v1/administration/branding`, { headers: as(TOM) })
    await request.delete(`${API}/api/v1/administration/email-templates/request_approved`, { headers: as(TOM) })
  })

  test('only a Service Administrator reads or changes them', async ({ request }) => {
    expect((await request.get(`${API}/api/v1/administration/branding`, { headers: as(ELEANOR) })).status()).toBe(403)
    expect((await request.put(`${API}/api/v1/administration/branding`, { headers: as(ELEANOR), data: { companyName: 'x' } })).status()).toBe(403)
    expect((await request.get(`${API}/api/v1/administration/email-templates`, { headers: as(ELEANOR) })).status()).toBe(403)
    expect((await request.get(`${API}/api/v1/administration/branding`, { headers: as(TOM) })).status()).toBe(200)
  })

  test('Customer Branding: contrast check, logo, save and live preview', async ({ page }) => {
    await openAs(page, TOM, 'modern', 'customer-branding')
    await expect(page.getByTestId('customer-branding')).toBeVisible()
    await page.getByTestId('brand-company').fill('Northwind Group')
    await page.getByTestId('brand-colour').fill('#E8A33D')
    await expect(page.getByTestId('brand-contrast')).toContainText('Fails AA')
    await expect(page.getByTestId('brand-save')).toBeDisabled()
    await page.getByRole('button', { name: /^Teal #0F6E6E/ }).click()
    await expect(page.getByTestId('brand-contrast')).toContainText('Passes AA')
    await page.getByTestId('brand-header').fill('Workspace governance notifications')
    await page.getByTestId('brand-footer').fill('Northwind Group · [Registered office address]')
    await page.getByTestId('brand-support').fill('https://intranet.example.com/it-support')
    await page.getByTestId('brand-logo-file').setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: PNG })
    await expect(page.getByTestId('brand-logo-preview').locator('img')).toBeVisible()
    await expect(page.getByTestId('brand-email-preview')).toContainText('Sent by RENORYS | Powered by REN-IT')
    await expect(page.getByTestId('brand-email-footer')).toContainText('Create. Govern. Protect.')
    await expect(page.getByTestId('brand-email-footer')).toHaveCSS('text-align', 'center')
    await page.getByTestId('brand-save').click()
    await expect(page.getByRole('status')).toContainText('Customer Branding saved')
    await expect(page.getByText(/Last changed by tom\.beckett/)).toBeVisible()
    await page.screenshot({ path: `${SHOTS}/customer-branding.png`, fullPage: true })
  })

  test('Email Templates: all available by default; customise one, preview, restore', async ({ page, request }) => {
    const overview = (await (await request.get(`${API}/api/v1/administration/email-templates`, { headers: as(TOM) })).json()) as {
      families: { family: string; templates: { kind: string; customised: boolean }[] }[]
      emailOn: boolean
    }
    expect(overview.families.map((f) => f.family)).toEqual(expect.arrayContaining(['Approvals', 'Renewals', 'Guest management']))
    await openAs(page, TOM, 'modern', 'email-templates')
    await page.getByTestId('email-template-request_approved').click()
    await expect(page.getByTestId('email-template-editor')).toContainText('Workspace request approved')
    await expect(page.getByTestId('email-template-request_approved')).toContainText('Default')
    await page.getByTestId('email-template-subject').fill('[{{company.name}}] {{notification.title}}')
    const body = page.getByTestId('email-template-body-body')
    await body.click()
    await page.keyboard.press('End')
    await page.keyboard.type(' Read the classification policy.')
    await page.getByTestId('rte-link').click()
    await page.getByTestId('rte-link-url').fill('https://intranet.example.com/policies/classification')
    await page.getByTestId('rte-link-insert').click()
    await expect(body.locator('a[href="https://intranet.example.com/policies/classification"]')).toHaveCount(1)
    await expect(page.getByTestId('email-off-note')).toBeVisible()
    await expect(page.getByTestId('email-template-test')).toBeDisabled()
    await page.getByTestId('email-template-save').click()
    await expect(page.getByRole('status')).toContainText('Template saved')
    await expect(page.getByTestId('email-template-request_approved')).toContainText('Customised')
    const saved = (await (await request.get(`${API}/api/v1/administration/email-templates/request_approved`, { headers: as(TOM) })).json()) as { subject: string; body: string }
    expect(saved.subject).toBe('[{{company.name}}] {{notification.title}}')
    expect(saved.body).toContain('target="_blank" rel="noopener noreferrer"')
    await page.getByTestId('email-template-preview').click()
    await expect(page.getByTestId('email-preview')).toContainText('[Northwind Group] Approval needed')
    const frame = page.frameLocator('[data-testid="email-preview-html"]')
    await expect(frame.getByText('Sent by RENORYS | Powered by REN-IT')).toBeVisible()
    await expect(frame.getByText('Create. Govern. Protect.')).toBeVisible()
    await page.screenshot({ path: `${SHOTS}/email-template-preview.png`, fullPage: true })
    await page.getByTestId('email-preview-plain').click()
    await expect(page.getByTestId('email-preview-text')).toContainText('View Request:') // the button says what it opens
    page.once('dialog', (d) => d.accept())
    await page.getByTestId('email-template-restore').click()
    await expect(page.getByTestId('email-template-request_approved')).toContainText('Default')
    // Audited, with the administrator's identity.
    const audit = await (await request.get(`${API}/api/v1/administration/audit?limit=50`, { headers: as(TOM) })).text()
    expect(audit).toContain('changed email template')
    expect(audit).toContain('changed Customer Branding')
  })

  test('both themes offer the pages to a Service Administrator only', async ({ page, browser }) => {
    await openAs(page, TOM, 'classic', 'email-templates')
    await expect(page.getByTestId('email-templates')).toBeVisible()
    await expect(page.getByRole('link', { name: 'Customer Branding' }).or(page.getByRole('button', { name: 'Customer Branding' })).first()).toBeVisible()
    const other = await browser.newPage()
    await openAs(other, ELEANOR, 'modern', 'customer-branding')
    await expect(other.getByRole('link', { name: 'Customer Branding' })).toHaveCount(0)
    await other.close()
  })
})
