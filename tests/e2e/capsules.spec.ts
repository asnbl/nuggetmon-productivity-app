import { expect, test } from '@playwright/test'
import { launch } from './launch'

/**
 * A player with nuggets to spare: one press opens several capsules, the rest of the app waits
 * while they come out, and the Nuggetdex doesn't give away what's inside before the capsule
 * opens. Seed 104 makes the pulls repeatable: LeBron (legendary), Oshawott, Chao and Teemo.
 */
test('multi-pull, a locked show and no spoilers', async () => {
  const run = await launch({ NUGGETMON_RNG_SEED: '104' }, { save: { nuggets: 450 } })
  const { win, shot } = run

  try {
    // The balance in the header is a way in too: nuggets are for capsules.
    await win.getByTestId('balance-button').click()
    await expect(win.getByTestId('nav-gacha')).toHaveAttribute('aria-current', 'page')
    const dexCount = win.getByTestId('gacha-dex-count')
    await expect(dexCount).toHaveText('1/64')
    // The price sits under the machine; both pull buttons sit on it.
    await expect(win.getByTestId('pull-price-note')).toHaveText('per pull')

    // --- Pull ×4 ----------------------------------------------------------------------
    await win.getByTestId('pull-many').click()
    await expect(win.getByTestId('balance')).toHaveText('50')
    // All four are new, but the panel keeps the old count until the capsule opens.
    await expect(win.getByTestId('skip')).toBeVisible()
    await expect(dexCount).toHaveText('1/64')

    // The show can't be walked away from: the other pages, the guide and the side card wait,
    // and say how to skip. The sound can still be turned down.
    await expect(win.getByTestId('skip-hint')).toBeVisible()
    for (const tab of ['nav-focus', 'nav-collection', 'balance-button', 'help-button']) {
      await expect(win.getByTestId(tab)).toBeDisabled()
      await expect(win.getByTestId(tab)).toHaveAttribute(
        'title',
        'Watch the pull, or press Space to skip'
      )
    }
    await expect(win.locator('aside')).toHaveAttribute('inert', '')
    await expect(win.getByTestId('sound-button')).toBeEnabled()

    // Left alone, the capsule drops and waits to be opened, still giving nothing away.
    await expect(win.getByTestId('capsule')).toBeFocused()
    await expect(dexCount).toHaveText('1/64')
    await expect(win.getByTestId('nav-focus')).toBeDisabled()
    await win.getByTestId('capsule').click()

    const reveal = win.getByTestId('reveal')
    await expect(reveal).toContainText('4 capsules opened')
    await expect(win.getByRole('dialog', { name: '4 capsules opened, best: LeBron' })).toBeVisible()
    await expect(win.getByTestId('reveal-item')).toHaveCount(4)
    await expect(win.getByTestId('dex-tick')).toHaveText('Nuggetdex 1 → 5/64')
    await expect(reveal.getByText('Best pull')).toBeVisible()
    await expect(win.getByTestId('reveal-item').first()).toContainText('LeBron')
    await expect(dexCount).toHaveText('5/64')
    await expect(win.getByTestId('nav-focus')).toBeEnabled()
    await expect(win.locator('aside')).not.toHaveAttribute('inert')
    // Another ×4 isn't affordable, and the reveal says why.
    await expect(reveal.getByRole('button', { name: 'Pull ×4 again' })).toBeDisabled()
    await expect(win.getByTestId('pull-again-note')).toHaveText(
      'You need 350 more nuggets to pull ×4 again.'
    )
    await win.waitForTimeout(700) // let the cards pop in
    await shot(win, 'multi-pull')
    await win.getByTestId('reveal-close').click()

    // --- Can't afford another ---------------------------------------------------------
    await expect(win.getByTestId('pull-button')).toBeDisabled()
    await expect(win.getByTestId('pull-price-note')).toHaveText('Need 50 more')
    await expect(win.getByTestId('pull-many')).toBeDisabled()
    await expect(win.getByText('Press Space to pull')).toBeHidden()
    // Space does nothing when there's nothing to pay with.
    await win.locator('body').press('Space')
    await expect(win.getByTestId('balance')).toHaveText('50')
    await shot(win, 'gacha-short')
  } finally {
    await run.close()
  }
})

test('Space pulls, then skips straight to the reveal', async () => {
  const run = await launch({ NUGGETMON_RNG_SEED: '43' }, { save: { nuggets: 200 } })
  const { win } = run

  try {
    await win.getByTestId('nav-gacha').click()
    await expect(win.getByText('Press Space to pull')).toBeVisible()
    await win.locator('body').press('Space')
    await expect(win.getByTestId('balance')).toHaveText('100')
    // Totoro is legendary, so the build-up is long (2.7s of shaking). Space skips all of it:
    // no capsule to open, just who came out.
    await expect(win.getByTestId('skip-hint')).toHaveText('Press Space to skip')
    await win.keyboard.press('Space')
    await expect(win.getByTestId('reveal-name')).toHaveText('Totoro', { timeout: 1000 })
    await expect(win.getByTestId('capsule')).toHaveCount(0)
    await expect(win.getByTestId('dex-tick')).toHaveText('Nuggetdex 1 → 2/64')
    // Screen readers hear what came out, not just "New Nuggetmon".
    await expect(
      win.getByRole('dialog', { name: 'Totoro, Legendary, new to your Nuggetdex' })
    ).toBeVisible()
    await expect(win.getByTestId('nav-focus')).toBeEnabled()

    // Once the capsule has dropped and taken focus, Space or Enter skips its opening too.
    await win.getByTestId('reveal-close').click()
    await expect(win.getByTestId('pull-button')).toBeFocused()
    await win.keyboard.press('Space')
    await expect(win.getByTestId('balance')).toHaveText('0')
    await expect(win.getByTestId('capsule')).toBeFocused()
    await win.keyboard.press('Enter')
    await expect(win.getByTestId('reveal')).toBeVisible({ timeout: 1000 })
    await expect(win.getByTestId('pull-again-note')).toHaveText(
      'You need 100 more nuggets to pull again.'
    )
  } finally {
    await run.close()
  }
})

test('with reduced motion, every capsule shows at once', async () => {
  const run = await launch({ NUGGETMON_RNG_SEED: '104' }, { save: { nuggets: 400 } })
  const { win } = run

  try {
    await win.emulateMedia({ reducedMotion: 'reduce' })
    await win.getByTestId('nav-gacha').click()
    await win.getByTestId('pull-many').click()
    await expect(win.getByTestId('capsule')).toBeFocused()
    await win.keyboard.press('Enter')
    await expect(win.getByTestId('reveal-item')).toHaveCount(4)
    // Enter skips to the reveal at once, so look on the frame it's first painted: animations
    // only start then. A staggered pop-in would still be under way two frames in.
    await win.evaluate(
      () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
    )
    // No staggered pop-in: nothing waits on a delay to appear.
    const hidden = await win.evaluate(() =>
      [...document.querySelectorAll('[data-testid="reveal-item"], [data-testid="dex-tick"] *')]
        .filter((el) => getComputedStyle(el).opacity !== '1')
        .map((el) => el.textContent)
    )
    expect(hidden).toEqual([])
  } finally {
    await run.close()
  }
})
