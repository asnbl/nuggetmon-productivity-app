import { expect, test } from '@playwright/test'
import { allowFakeFocusApp, launch } from './launch'

/**
 * A new player's first few minutes: pull a capsule, browse the collection, then run a
 * one-minute focus session (time-scaled) with a fake app always in front. Seed 43 makes the
 * first capsule a legendary, so the screenshots show the full build-up.
 */
test('a new player can pull a capsule, focus, and get paid', async () => {
  const run = await launch({
    NUGGETMON_FAKE_ACTIVE_APP: 'fake:focus-app',
    NUGGETMON_TIME_SCALE: '10',
    NUGGETMON_RNG_SEED: '43'
  })
  const { win, shot } = run

  try {
    await expect(win.getByTestId('balance')).toHaveText('100')
    await shot(win, '1-focus-setup')

    // --- Capsule machine -------------------------------------------------------------
    await win.getByTestId('nav-gacha').click()
    await shot(win, '2-gacha')
    await win.getByTestId('pull-button').click()
    await win.waitForTimeout(1200) // mid build-up: a legendary shakes the longest
    await shot(win, '2a-shaking')
    await expect(win.getByTestId('capsule')).toBeEnabled()
    await win.waitForTimeout(900) // let the drop-and-bounce animation finish
    await shot(win, '2b-capsule-dropped')
    await win.getByTestId('capsule').click()
    await expect(win.getByTestId('reveal-name')).toHaveText('Totoro')
    await expect(win.getByTestId('balance')).toHaveText('0')
    await win.waitForTimeout(1000) // let the portrait, badge and Nuggetdex count pop in
    await shot(win, '3-reveal')
    await win.getByTestId('reveal-close').click()

    // --- Collection -------------------------------------------------------------------
    await win.getByTestId('nav-collection').click()
    // Renaming happens on the details card, a click away from the collection card.
    await win.getByRole('button', { name: 'Details for Totoro' }).click()
    await win.getByRole('button', { name: 'Rename Totoro' }).click()
    await win.keyboard.type('Toto')
    await expect(win.getByTestId('nickname-count')).toHaveText('4/24')
    await win.keyboard.press('Enter')
    await expect(win.getByRole('button', { name: 'Rename Toto' })).toBeVisible()
    await win.keyboard.press('Escape')
    await expect(win.getByRole('button', { name: 'Details for Toto' })).toBeFocused()
    await win.mouse.move(0, 0)
    await shot(win, '4-collection')
    await win.getByTestId('dex-tab').click()
    await expect(win.getByTestId('dex-count')).toHaveText(/^[12]\/64$/)
    await shot(win, '5-nuggetdex')

    // --- Focus session ----------------------------------------------------------------
    await win.getByTestId('nav-focus').click()
    await allowFakeFocusApp(win)
    // Each ticked app gets an optional, labelled title filter, tucked behind a small link.
    await win.getByRole('button', { name: 'Title filter for Fake Focus App' }).click()
    const keywords = win.getByRole('textbox', { name: 'Title keywords for Fake Focus App' })
    await expect(keywords).toBeFocused()
    await keywords.fill('pretend')
    await keywords.press('Enter')
    await expect(win.getByRole('button', { name: /Only: pretend/ })).toBeVisible()

    // The partner can be swapped right here, without leaving the Focus page.
    await win.getByTestId('change-partner').click()
    const options = win.getByTestId('partner-option')
    await expect(options).toHaveCount(2)
    await options.nth(1).click()
    await expect(win.getByRole('dialog')).toBeHidden()

    // Ctrl+Enter starts straight from the minutes box, using what was just typed.
    const minutes = win.getByTestId('minutes-input')
    await minutes.fill('1')
    await minutes.press('Control+Enter')
    await expect(win.getByTestId('session-status')).toContainText('On task')
    await shot(win, '6-session-running')

    // 60 focused seconds = 20 nuggets, +5 perfect-focus bonus. Too short for the partner bonus.
    await expect(win.getByTestId('result-modal')).toBeVisible({ timeout: 20_000 })
    await expect(win.getByTestId('result-earned')).toHaveText('+25')
    await expect(win.getByTestId('result-next-capsule')).toHaveText(
      '75 more nuggets to your next capsule'
    )
    await expect(win.getByTestId('result-modal')).toContainText('Partner bonus needs 10 min focus')
    await shot(win, '7-session-complete')
    await win.getByTestId('result-done').click()
    await expect(win.getByTestId('balance')).toHaveText('25')

    // The save file on disk reflects it (writes are debounced, so poll briefly).
    await expect
      .poll(() => run.readSave<{ stats: { sessionsCompleted: number } }>().stats.sessionsCompleted)
      .toBe(1)
  } finally {
    await run.close()
  }
})

/** A typed length is the length you get, even when you click Start without leaving the box. */
test('a typed custom length starts a session of that length', async () => {
  const run = await launch({})
  const { win } = run
  try {
    // Start can be reached and explains itself before any app is ticked.
    const start = win.getByTestId('start-button')
    await expect(start).toHaveAttribute('aria-disabled', 'true')
    await expect(start).toHaveAccessibleDescription('Tick an app on the right :)')
    await allowFakeFocusApp(win)
    await expect(start).toHaveAttribute('aria-disabled', 'false')

    await win.getByTestId('minutes-input').fill('37')
    await expect(start).toHaveText('Start 37 min focus →')
    await start.click()
    await expect(win.getByTestId('session-clock')).toHaveText(/^(37:00|36:5\d)$/)
    await expect(win.getByText('of 37:00 focus')).toBeVisible()
  } finally {
    await run.close()
  }
})

test('tall art stays inside its portrait frame', async () => {
  const run = await launch(
    {},
    {
      save: {
        mons: [
          { uid: 'ted', speciesId: 'ted', hp: 100, obtainedAt: 1 },
          { uid: 'goku', speciesId: 'goku', hp: 100, obtainedAt: 2 }
        ],
        partnerUid: 'ted',
        discovered: ['ted', 'goku']
      }
    }
  )
  const { win } = run
  // How far each portrait picture pokes out of its frame, in pixels.
  const overflow = async (): Promise<number[]> => {
    await win.waitForFunction(() => [...document.images].every((img) => img.complete))
    return win.evaluate(() =>
      [...document.querySelectorAll('img')]
        .filter((img) => img.parentElement?.style.width)
        .map((img) => {
          const r = img.getBoundingClientRect()
          const p = img.parentElement!.getBoundingClientRect()
          return Math.round(Math.max(r.bottom - p.bottom, p.top - r.top))
        })
    )
  }

  try {
    await expect(win.getByTestId('partner-name')).toHaveText('Ted')
    expect(Math.max(...(await overflow()))).toBeLessThanOrEqual(0)
    await win.getByTestId('nav-collection').click()
    await expect(win.getByRole('button', { name: 'Details for Goku' })).toBeVisible()
    const team = await overflow()
    expect(team.length).toBeGreaterThanOrEqual(2)
    expect(Math.max(...team)).toBeLessThanOrEqual(0)
  } finally {
    await run.close()
  }
})
