import { expect, test, type Page } from '@playwright/test'

/**
 * Correcting earlier answers while creating a workspace, and finding any owner in the directory
 * (UAT findings, 21 Dec 2026), in both themes.
 */

const ELEANOR = 'eleanor.vance@cloudaventa.onmicrosoft.com'
const PRIYA = 'priya.nair@cloudaventa.onmicrosoft.com'
const SHOTS = 'test-results/create-edit-answers'

/** The conversation as Eleanor. The unsearched people list leaves Priya out, as a directory
 *  larger than one page did to someone in UAT; searches go to the service untouched. */
async function open(page: Page, theme: 'modern' | 'classic') {
  await page.addInitScript((t) => localStorage.setItem('polaris-ui-theme', t), theme)
  await page.route('**/api/v1/**', (route) => route.continue({ headers: { ...route.request().headers(), 'x-polaris-user': ELEANOR } }))
  await page.route(/\/api\/v1\/users$/, async (route) => {
    const response = await route.fetch()
    const people = (await response.json()) as { upn: string }[]
    await route.fulfill({ response, json: people.filter((p) => p.upn !== PRIYA) })
  })
  await page.route(/\/api\/v1\/users\?q=Lin/, (route) =>
    route.fulfill({ json: [{ upn: 'lin_partner#EXT#@t.example', displayName: 'Lin Guest', id: 'g1', divisionCode: null, division: null, jobTitle: null, guest: true }] }),
  )
  await page.goto('/?view=create-workspace')
  await page.getByRole('button', { name: theme === 'modern' ? 'Start workspace request' : 'Start', exact: true }).click()
}

async function choose(page: Page, name: string) {
  const option = page.getByRole('option', { name, exact: true })
  await expect(option).toBeVisible()
  await option.click()
}

async function answer(page: Page, placeholder: string, value: string) {
  const field = page.getByPlaceholder(placeholder)
  await expect(field).toBeVisible()
  await field.fill(value)
  await field.press('Enter')
}

const edit = (page: Page, what: string) => page.getByRole('button', { name: `Edit the ${what}`, exact: true })

for (const theme of ['modern', 'classic'] as const) {
  test.describe(`Create workspace: changing answers (${theme})`, () => {
    test.setTimeout(180_000)

    test('an earlier answer is corrected in place, and from the final review', async ({ page }) => {
      const good = `Harbour${Date.now().toString(36).replace(/[0-9]/g, (d) => 'abcdefghij'[Number(d)]).slice(-6)}`
      await open(page, theme)
      await choose(page, 'External Collaboration')
      await answer(page, 'e.g. Project CloudAventa', 'Harbor Typo')
      await choose(page, 'Information Technology (IT)')
      await expect(page.getByText(/IT-HarborTypo-EXT/).first()).toBeVisible()

      // Mid-conversation: the name, then the division. The question being asked is still there after.
      await edit(page, 'workspace name').click()
      const field = page.getByRole('textbox', { name: 'New workspace name' })
      await expect(field).toHaveValue('Harbor Typo')
      await page.screenshot({ path: `${SHOTS}/${theme}-editing-text.png` })
      await field.fill(good)
      await field.press('Enter')
      await expect(page.getByText(`Call it ${good}.`)).toBeVisible()
      await expect(page.getByText('Call it Harbor Typo.')).toHaveCount(0)
      await expect(page.getByText(new RegExp(`IT-${good}-EXT`)).first()).toBeVisible()

      await edit(page, 'division').click()
      await expect(page.getByTestId('edit-answer')).toContainText('Currently “Information Technology (IT)”')
      await page.screenshot({ path: `${SHOTS}/${theme}-editing-choice.png` })
      await choose(page, 'Human Resources (HR)')
      await expect(page.getByText(new RegExp(`HR-${good}-EXT`)).first()).toBeVisible()
      await expect(page.getByText('Do you want to enable file archiving for this workspace?')).toHaveCount(1)
      await expect(page.getByText('What should the workspace be called?', { exact: false })).toHaveCount(1)

      // Cancelling changes nothing.
      await edit(page, 'division').click()
      await page.getByTestId('edit-answer').getByRole('button', { name: 'Cancel' }).click()
      await page.getByRole('option', { name: /^No/ }).click() // file archiving

      // The Primary is the requester, filled in; only the Secondary is asked for.
      await expect(page.getByText('You are the primary Business Owner by default.', { exact: false })).toBeVisible()
      await expect(page.getByText('A secondary Business Owner is required', { exact: false })).toBeVisible()
      await choose(page, 'Amara Okafor')
      const reason = page.getByPlaceholder('e.g. Buy-side advisory mandate for a live transaction.')
      const submit = page.getByRole('button', { name: 'Provision workspace' })
      await expect(reason.or(submit)).toBeVisible()
      if (await reason.isVisible()) await answer(page, 'e.g. Buy-side advisory mandate for a live transaction.', 'Partner work.')

      // The final review: a name policy refuses, then the right one, without starting again.
      await expect(submit).toBeEnabled()
      await edit(page, 'workspace name').click()
      await field.fill('AB')
      await field.press('Enter')
      await expect(page.getByText('Workspace names must be at least 3 characters.')).toBeVisible()
      await expect(submit).toBeDisabled()
      await page.getByRole('button', { name: 'Change the workspace name' }).click() // from the summary
      await field.fill(good)
      await field.press('Enter')
      await expect(submit).toBeEnabled()

      // The Primary becomes the person who was Secondary: only the Secondary is asked again.
      await edit(page, 'primary Business Owner').click()
      await choose(page, 'Amara Okafor')
      await expect(page.getByText(/choice for the secondary Business Owner no longer fits/)).toBeVisible()
      await expect(submit).toHaveCount(0)
      await choose(page, 'Eleanor Vance')
      await expect(submit).toBeEnabled()
      await page.screenshot({ path: `${SHOTS}/${theme}-review.png` })

      const sent = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/api/v1/workspaces'))
      await submit.click()
      expect((await sent).postDataJSON()).toMatchObject({
        workspaceType: 'External Collaboration', name: good, divisionCode: 'HR', fileArchiving: false,
        primaryOwner: 'amara.okafor@cloudaventa.onmicrosoft.com', secondaryOwner: ELEANOR,
      })
      // Submitted: nothing can be edited any more.
      await expect(page.getByRole('button', { name: /^Edit the / })).toHaveCount(0)
    })

    test('changing the type keeps what still applies and asks what is new', async ({ page }) => {
      await open(page, theme)
      await choose(page, 'External Collaboration')
      await answer(page, 'e.g. Project CloudAventa', 'Switch Over')
      await choose(page, 'Information Technology (IT)')
      await page.getByRole('option', { name: /^Yes/ }).click() // file archiving
      await edit(page, 'workspace type').click()
      await choose(page, 'GADD Deal Site')
      // The type fixes the division; the label is now a question, and so is the deal code.
      await expect(page.getByText(/No longer needed: division\./)).toBeVisible()
      await expect(page.getByText(/Personal data \(PII\) cannot be stored in this site/)).toHaveCount(0)
      await choose(page, 'Confidential')
      await choose(page, 'No') // PII/GDPR
      // Name and file archiving were kept, so the deal code comes next.
      await answer(page, 'e.g. GADD-2026-0142', 'GADD-2026-0142')
      await expect(page.getByText('GA-SwitchOver-CONF').first()).toBeVisible()
    })

    test('an owner beyond the first page is found by first name, surname, full name and email', async ({ page }) => {
      await open(page, theme)
      await choose(page, 'External Collaboration')
      await answer(page, 'e.g. Project CloudAventa', 'People Search')
      await choose(page, 'Information Technology (IT)')
      await page.getByRole('option', { name: /^No/ }).click()
      await edit(page, 'primary Business Owner').click()
      const box = page.getByRole('combobox')
      const priya = page.getByRole('option', { name: 'Priya Nair', exact: true })
      await expect(page.getByRole('option').first()).toContainText('you (default)')
      await expect(priya).toHaveCount(0)
      // A guest is never offered as an owner, however they are looked for; the picker says why.
      await box.fill('Lin Guest')
      await expect(page.getByTestId('picker-unavailable')).toContainText('Lin Guest is an external guest')
      await expect(page.getByRole('option')).toHaveCount(0)
      await box.fill('')
      for (const text of ['Priya', 'Nair', 'Priya Nair', PRIYA]) {
        await box.fill(text)
        await expect(priya).toBeVisible()
        await box.fill('')
      }
      await box.fill('nobody-by-this-name')
      await expect(page.getByText('No options match “nobody-by-this-name”.')).toBeVisible()
      await box.fill('Nair')
      await priya.click()
      // The Primary can't also be the Secondary, and the picker says why.
      await expect(page.getByText('A secondary Business Owner is required', { exact: false })).toBeVisible()
      await box.fill('Priya')
      await expect(page.getByTestId('picker-unavailable')).toContainText('Priya Nair is already the primary Business Owner')
      await expect(page.getByRole('option')).toHaveCount(0)
      await page.screenshot({ path: `${SHOTS}/${theme}-already-primary.png` })
    })
  })
}
