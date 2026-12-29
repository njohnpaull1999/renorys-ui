import { expect, test, type APIRequestContext, type Page } from '@playwright/test'

/**
 * "Insert dynamic field" (UAT, 21 Dec 2026): a field goes in where the cursor is, in the subject or
 * in the text, never appended to the subject while editing the text; the toolbar's Insert field menu
 * does the same for the text. Both themes. Nothing is saved: the template keeps its stored version.
 */

const GOV = 'gov.admin@cloudaventa.onmicrosoft.com'
const TOM = 'tom.beckett@cloudaventa.onmicrosoft.com'
const API = process.env.API_URL ?? 'http://localhost:8000'
const as = (upn: string) => ({ 'x-polaris-user': upn })

async function openAs(page: Page, upn: string, theme: 'modern' | 'classic') {
  await page.addInitScript((t) => localStorage.setItem('polaris-ui-theme', t), theme)
  await page.route('**/api/v1/**', (route) => route.continue({ headers: { ...route.request().headers(), ...as(upn) } }))
  await page.goto('/?view=email-templates')
}

async function userId(request: APIRequestContext, q: string): Promise<string> {
  const r = await request.get(`${API}/api/v1/identity/users?q=${q}`, { headers: as(GOV) })
  return ((await r.json()) as { items: { id: string }[] }).items[0].id
}

test.describe.serial('Insert dynamic field', () => {
  test.skip(!!process.env.PRODUCTION, 'local demo identities only')

  test.beforeAll(async ({ request }) => {
    const data = { roles: [{ roleId: 'builtin:service-administrator', scope: 'tenant' }],
                   principals: [{ type: 'user', id: await userId(request, 'tom.beckett') }], justification: 'e2e: email template fields' }
    const appoint = await request.post(`${API}/api/v1/identity/assignments/batch`, { headers: as(GOV), data })
    expect([201, 409], await appoint.text()).toContain(appoint.status())
  })

  for (const theme of ['modern', 'classic'] as const) {
    test(`${theme}: fields go where the cursor is`, async ({ page }) => {
      await openAs(page, TOM, theme)
      await page.getByTestId('email-template-request_awaiting_approval').click()
      await expect(page.getByText('Insert dynamic field', { exact: true })).toBeVisible()
      await expect(page.getByText('Insert a field in the subject')).toHaveCount(0)
      const fields = page.getByTestId('email-template-fields')
      const subject = page.getByTestId('email-template-subject')
      const body = page.getByTestId('email-template-body-body')

      // Subject: at the cursor, not at the end.
      await subject.fill('Approve now')
      await subject.click()
      await page.keyboard.press('Home')
      await page.keyboard.press('ArrowRight')
      await page.keyboard.press('ArrowRight')
      await page.keyboard.press('ArrowRight')
      await page.keyboard.press('ArrowRight')
      await page.keyboard.press('ArrowRight')
      await page.keyboard.press('ArrowRight')
      await page.keyboard.press('ArrowRight')
      await fields.getByRole('button', { name: 'workspace.name', exact: true }).click()
      await expect(subject).toHaveValue('Approve{{workspace.name}} now')
      await page.keyboard.type('!') // the cursor stayed just after the field
      await expect(subject).toHaveValue('Approve{{workspace.name}}! now')

      // Text: at the cursor; the subject is left alone.
      await body.click()
      await page.keyboard.press('Control+End')
      await page.keyboard.type(' Owner:')
      await fields.getByRole('button', { name: 'recipient.first_name', exact: true }).click()
      await expect(body).toContainText('Owner:{{recipient.first_name}}')
      await expect(subject).toHaveValue('Approve{{workspace.name}}! now')
      await page.keyboard.type(' thanks')
      await expect(body).toContainText('{{recipient.first_name}} thanks')

      // The toolbar's Insert field menu: also at the text's cursor.
      await page.getByTestId('rte-field').selectOption('workspace.classification')
      await expect(body).toContainText('thanks{{workspace.classification}}')
      await expect(subject).toHaveValue('Approve{{workspace.name}}! now')

      // Back to the subject: fields go there again.
      await subject.click()
      await page.keyboard.press('End')
      await fields.getByRole('button', { name: 'role', exact: true }).click()
      await expect(subject).toHaveValue('Approve{{workspace.name}}! now{{role}}')
    })
  }
})
