import { expect, test, type Page } from '@playwright/test'

/**
 * How a guest reaches a workspace, on guest renewal and in My Guest Users: every source on one
 * entry, what RENORYS can't remove with the way to have it removed, and a removal still waiting.
 * The demo directory has no such guest, so the workspaces are added to the API's answer here;
 * tests/test_guest_workspace_counts.py covers the API itself. Needs a guest sponsored by Eleanor
 * (guest-lifecycle.spec.ts makes one).
 */

const API = process.env.API_URL ?? 'http://localhost:8000'
const ELEANOR = 'eleanor.vance@cloudaventa.onmicrosoft.com'
const HOW = 'Access comes through the Microsoft Entra group Partners, so RENORYS doesn\u2019t remove it.'

const path = (kind: string, label: string, detail: string, removable: boolean) =>
  ({ kind, label, detail, group: null, groupId: null, role: 'Member', rank: 20, levels: [], removable })
const WORKSPACE = {
  workspaceId: 'ws-e2e', siteId: 's', url: 'https://example.sharepoint.com/sites/e2e', groupId: null, registeredOnly: false,
  name: 'EXT Project', type: 'External Collaboration', classification: 'Confidential', owners: [ELEANOR], role: 'Member',
  source: 'SharePoint group, Inherited through a group', removable: false,
  paths: [path('sharepoint-group', 'SharePoint group', 'In the site’s SharePoint group EXT Project Visitors', true),
          path('inherited', 'Inherited through a group', 'Through the Microsoft Entra group Partners', false)],
  cantRemove: [{ kind: 'inherited', label: 'Inherited through a group', detail: 'Through the Microsoft Entra group Partners',
                 group: 'Partners', groupId: 'g', alsoGives: ['Second'], how: HOW }],
}
const FOLLOW_UP = {
  id: 'gaf-e2e', guestId: '', guestEmail: '', guestName: '', workspaceId: 'ws-e2e', workspaceName: 'EXT Project', askedBy: ELEANOR,
  askedAt: '2026-12-01T09:00:00+00:00', askedOf: [ELEANOR], status: 'open', steps: [HOW], problems: [],
  sources: ['Inherited through a group'], escalatedAt: null, closedAt: null,
}

async function open(page: Page, id: string, theme: string, view: string) {
  await page.addInitScript((t) => localStorage.setItem('polaris-ui-theme', t), theme)
  await page.route('**/api/v1/**', (r) => r.continue({ headers: { ...r.request().headers(), 'x-polaris-user': ELEANOR } }))
  await page.route(new RegExp(`/api/v1/guests/${id}(/renewal)?$`), async (r) => {
    const answer = await r.fetch({ headers: { ...r.request().headers(), 'x-polaris-user': ELEANOR } })
    const body = await answer.json()
    await r.fulfill({ response: answer, json: { ...body, ...(body.progress && { progress: { ...body.progress, stage: 'overview', decisions: {} } }), workspaces: [WORKSPACE], workspaceCount: 1, accessFollowUps: [FOLLOW_UP] } })
  })
  await page.goto(`/?view=${view}&item=${id}`)
}

for (const theme of ['modern', 'classic']) {
  test(`every source and what can't be removed are shown (${theme})`, async ({ page, request }) => {
    test.skip(!!process.env.PRODUCTION, 'local demo identities only')
    const r = await request.get(`${API}/api/v1/guests?scope=mine`, { headers: { 'x-polaris-user': ELEANOR } })
    const { items } = (await r.json()) as { items: { id: string }[] }
    test.skip(items.length === 0, 'no guest sponsored by this person')

    await open(page, items[0].id, theme, 'guest-users')
    const panel = page.getByRole('dialog')
    await expect(panel).toContainText('EXT Project')
    await expect(panel).toContainText('SharePoint group')
    await expect(panel).toContainText('Inherited through a group')
    await page.screenshot({ path: `test-results/guest-access-sources/${theme}-details.png` })

    await open(page, items[0].id, theme, 'guest-renewal')
    await page.getByTestId('guest-start-renewal').click()
    await page.getByRole('button', { name: 'Continue' }).click()
    await expect(page.getByText('Inherited through a group').first()).toBeVisible()
    await expect(page.getByTestId('guest-access-follow-ups')).toContainText('EXT Project')
    await expect(page.getByTestId('guest-cant-remove')).toHaveCount(0)
    await page.getByRole('radio', { name: 'Remove' }).click()
    await expect(page.getByTestId('guest-cant-remove')).toContainText(HOW)
    await expect(page.getByRole('button', { name: 'Continue' })).toBeEnabled()
    await page.screenshot({ path: `test-results/guest-access-sources/${theme}-renewal.png`, fullPage: true })
  })
}
