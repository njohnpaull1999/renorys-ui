import { expect, test, type Page } from '@playwright/test'

/**
 * Home dashboard consistency (approved 27 Dec 2026). Every Needs attention figure is the server's
 * (`/me/counters`), workspace violations and AI agent findings are separate, and each figure opens the page
 * it was counted from, filtered, showing the same total. Run as an administrator and as an ordinary
 * Business Owner, in the Modern screens under each theme that uses them (Modern, Signature Light, Signature Dark).
 */
const API = process.env.API_URL ?? 'http://localhost:8000'
const GOV = 'gov.admin@cloudaventa.onmicrosoft.com'
const ELEANOR = 'eleanor.vance@cloudaventa.onmicrosoft.com'
const THEMES = ['modern', 'signature-light', 'signature-dark'] as const
type Counters = Record<string, number>

async function openHome(page: Page, upn: string, theme: string) {
  await page.addInitScript((t) => localStorage.setItem('polaris-ui-theme', t), theme)
  await page.route('**/api/v1/**', (route) =>
    route.continue({ headers: { ...route.request().headers(), 'x-polaris-user': upn } }),
  )
  await page.goto('/?view=home')
}

async function counters(page: Page, upn: string): Promise<Counters> {
  const res = await page.request.get(`${API}/api/v1/me/counters`, { headers: { 'x-polaris-user': upn } })
  expect(res.ok()).toBeTruthy()
  return res.json()
}

const figure = (page: Page, id: string) => page.getByTestId(`needs-attention-${id}`)

async function expectFigure(page: Page, id: string, value: number | undefined) {
  await expect(figure(page, id)).toContainText(value === undefined ? '—' : String(value))
}

for (const theme of THEMES) {
  for (const [who, upn] of [['administrator', GOV], ['Business Owner', ELEANOR]] as const) {
    test(`Home figures equal the server's and open filtered (${who}, ${theme})`, async ({ page }) => {
      const c = await counters(page, upn)
      await openHome(page, upn, theme)
      if (who === 'Business Owner') {
        // An ordinary owner's Home is the personal one (their services and approvals): no estate-wide figures.
        // Their unique-permission figure is about their own workspaces and opens Manage Workspaces.
        await expect(page.getByText('My licensed services')).toBeVisible()
        await expect(page.getByTestId('home-needs-attention')).toHaveCount(0)
        expect(c['m-unique-central']).toBe(0)
        return
      }
      await expect(page.getByTestId('home-needs-attention')).toBeVisible()

      await expectFigure(page, 'violations', c['m-violations'])
      await expect(figure(page, 'violations')).toContainText(`in ${c['m-violation-workspaces']} workspace`)
      // AI agent findings: their own line, only when the server gives the figure (Agents entitlement).
      if ('m-agent-findings' in c) await expectFigure(page, 'agent-findings', c['m-agent-findings'])
      else await expect(figure(page, 'agent-findings')).toHaveCount(0)
      await expectFigure(page, 'unique', c['m-unique'])
      if (c['m-unique-unknown']) await expect(figure(page, 'unique')).toContainText(`${c['m-unique-unknown']} unknown`)
      // Renewals due or overdue and new governance findings: separate figures (28 Dec 2026).
      await expectFigure(page, 'reviews', c['m-renewals'])
      await expectFigure(page, 'findings', c['m-findings'])
      await expectFigure(page, 'certifications', c['m-cert'])
      await expectFigure(page, 'approvals', c['m-approvals'])
      await expect(figure(page, 'certifications')).toContainText('Workspace Renewal & Recertification due')

      // Unique permissions: the central tab for someone who may open it, else Manage Workspaces, filtered.
      await figure(page, 'unique').click()
      if (c['m-unique-central'] === 1) {
        const chip = page.getByRole('button', { name: /^Unique permissions\s*\d+$/ })
        await expect(chip).toHaveAttribute('aria-pressed', 'true')
        await expect(chip).toContainText(String(c['m-unique']))
      } else {
        await expect(page.getByRole('radio', { name: /Unique perms/ }).or(page.getByRole('button', { name: /Unique perms/ })).first())
          .toBeVisible()
      }

      // Workspace Renewal & Recertification: opens on "Due for me", the rows the figure counts.
      await page.goto('/?view=home')
      await figure(page, 'certifications').click()
      const mine = page.getByRole('tab', { name: /^Due for me/ })
      await expect(mine).toHaveAttribute('aria-selected', 'true')
      await expect(mine).toContainText(String(c['m-cert']))

      // Violations open Policy Violations; approvals open the Approvals tab.
      await page.goto('/?view=home')
      await figure(page, 'violations').click()
      await expect(page.getByRole('heading', { name: /Policy violations/i }).first()).toBeVisible()
      await page.goto('/?view=home')
      await figure(page, 'approvals').click()
      await expect(page.getByRole('tab', { name: /^Approvals/ })).toHaveAttribute('aria-selected', 'true')
    })
  }
}
