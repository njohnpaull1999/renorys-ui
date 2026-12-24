import { expect, test, type APIRequestContext, type Browser, type Page } from '@playwright/test'

/**
 * A link to one request is used once (defect of 24 Dec 2026). After the person moves on, a
 * background refresh, or a page load at the same address (what a sign-in renewal's return does),
 * must not take them back to it or mark it again. A link they click deliberately still opens it.
 * Two browser sessions, both themes: James works in one; Eleanor approves in the other, which makes
 * James's bell and counters change while he is elsewhere.
 */

const API = process.env.API_URL ?? 'http://localhost:8000'
const ELEANOR = 'eleanor.vance@cloudaventa.onmicrosoft.com'
const JAMES = 'james.whitfield@cloudaventa.onmicrosoft.com'
const SHOTS = 'test-results/deep-link-background'
const headers = (upn: string) => ({ 'x-polaris-user': upn })

interface Note { title: string; link: string; kind: string }

async function post<T>(request: APIRequestContext, upn: string, path: string, data: unknown = {}): Promise<T> {
  const r = await request.post(`${API}/api/v1${path}`, { headers: headers(upn), data })
  expect(r.ok(), `${path}: ${r.status()} ${await r.text()}`).toBeTruthy()
  return (await r.json()) as T
}

const notes = async (request: APIRequestContext, upn: string) =>
  (await (await request.get(`${API}/api/v1/notifications?limit=50`, { headers: headers(upn) })).json()).items as Note[]

/** A workspace request Eleanor (Primary) has to approve before James (Secondary) is asked. */
async function workspaceRequest(request: APIRequestContext, name: string): Promise<string> {
  const r = await post<{ id: string }>(request, ELEANOR, '/workspaces', {
    workspaceType: 'GADD Deal Site', name, divisionCode: 'GA', sensitivity: 'Confidential', primaryOwner: ELEANOR,
    secondaryOwner: JAMES, dealCode: 'GADD-2026-0142', justification: 'Deep link check.', personalData: 'No',
    aiReady: false, fileArchiving: true,
  })
  return r.id
}

async function session(browser: Browser, upn: string, theme: 'modern' | 'classic'): Promise<Page> {
  const context = await browser.newContext()
  const page = await context.newPage()
  await page.addInitScript((t) => localStorage.setItem('polaris-ui-theme', t), theme)
  await page.route('**/api/v1/**', (route) => route.continue({ headers: { ...route.request().headers(), ...headers(upn) } }))
  return page
}

/** Goes to a page from the sidebar, opening its group when it is closed. */
async function fromSidebar(page: Page, label: string) {
  const entry = page.getByRole('navigation').or(page.locator('[data-sidebar="content"]')).getByText(label, { exact: true }).first()
  if (!(await entry.isVisible())) {
    for (const g of await page.locator('[data-testid^="nav-group-"]').all()) {
      if ((await g.getAttribute('aria-expanded')) === 'false') await g.click()
      if (await entry.isVisible()) break
    }
  }
  await entry.click()
}

test.describe('A request link is used once', () => {
  test.skip(!!process.env.PRODUCTION, 'local demo identities only')

  for (const theme of ['modern', 'classic'] as const) {
    test(`background refresh and a page load don't reopen it; a clicked link does (${theme})`, async ({ browser, request }) => {
      test.setTimeout(240_000)
      const stamp = Date.now()
      const first = await workspaceRequest(request, `Link once ${theme} A ${stamp}`)
      await post(request, ELEANOR, `/requests/${first}/approve`)
      const link = (await notes(request, JAMES)).find((n) => n.link.endsWith(first))!.link
      expect(link).toBe(`/?view=approvals&item=${first}`)

      // James opens the email's link: the request is shown and marked briefly, without a ring.
      const james = await session(browser, JAMES, theme)
      await james.goto(link)
      const entry = james.locator(`[data-item="${first}"]`)
      await expect(entry).toHaveAttribute('data-linked', 'true')
      await expect(entry).toBeFocused()
      expect(await entry.getAttribute('class')).not.toMatch(/\bring-/)
      // A brief tint and brand accent on the request's card, then its own colours again.
      const card = entry.locator(':scope > :last-child')
      const tint = () => card.evaluate((el) => getComputedStyle(el).backgroundColor)
      const marked = await tint()
      await james.screenshot({ path: `${SHOTS}/${theme}-1-linked.png` })
      expect(await card.evaluate((el) => getComputedStyle(el).boxShadow)).toContain('inset')
      await expect.poll(async () => card.evaluate((el) => el.getAnimations().length), { timeout: 10_000 }).toBe(0)
      expect(await tint()).not.toBe(marked)

      // He moves on, and searches there.
      await fromSidebar(james, 'My Workspaces')
      const search = james.getByRole('searchbox').or(james.getByRole('textbox')).first()
      await search.fill('Link once')
      await expect.poll(() => new URL(james.url()).search).toBe('')

      // Eleanor, in her own session, approves a second request: James is asked again.
      const second = await workspaceRequest(request, `Link once ${theme} B ${stamp}`)
      const eleanor = await session(browser, ELEANOR, theme)
      await eleanor.goto(`/?view=approvals&item=${second}`)
      await eleanor.locator(`[data-item="${second}"]`).getByTestId('approval-approve').click()
      await expect.poll(async () => (await notes(request, JAMES)).some((n) => n.link.endsWith(second)), { timeout: 30_000 }).toBe(true)

      // James's bell refreshes in the background (returning to the window): he stays where he is.
      const bell = james.getByTestId('notification-bell')
      const before = await bell.getAttribute('aria-label')
      await james.evaluate(() => window.dispatchEvent(new Event('focus')))
      await james.waitForTimeout(16_000) // past the 15 s focus guard
      await james.evaluate(() => window.dispatchEvent(new Event('focus')))
      await expect.poll(() => bell.getAttribute('aria-label'), { timeout: 30_000 }).not.toBe(before)
      await expect(search).toHaveValue('Link once')
      await expect(james.locator('[data-item]')).toHaveCount(0)
      await expect(james.locator('[data-linked]')).toHaveCount(0)

      // A page load at the current address (what a sign-in renewal's return does) doesn't go back.
      await james.reload()
      await expect(james.getByTestId('notification-bell')).toBeVisible()
      await james.waitForTimeout(2000)
      expect(new URL(james.url()).searchParams.get('item')).toBeNull()
      await expect(james.locator(`[data-item="${first}"]`)).toHaveCount(0)
      await expect(james.locator('[data-linked]')).toHaveCount(0)

      // Clicking the new notification deliberately opens that request.
      await james.getByTestId('notification-bell').click()
      await james.getByTestId('notification-list').getByText(/awaiting your approval/).first().click()
      await james.waitForURL(`**/?view=approvals&item=${second}`)
      await expect(james.locator(`[data-item="${second}"]`)).toHaveAttribute('data-linked', 'true')
      await james.screenshot({ path: `${SHOTS}/${theme}-2-bell-link.png` })

      await eleanor.context().close()
      await james.context().close()
    })
  }
})
