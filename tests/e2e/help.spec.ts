import { expect, test } from '@playwright/test'
import { BALANCE } from '../../src/shared/balance'
import { launch, resizeMainWindow } from './launch'

/**
 * The "?" button beside the sound button opens a short guide. F1 opens it too, Escape and
 * "Got it" close it, and focus goes back to where it was.
 */
test('how to play: the ? button, F1, and closing', async () => {
  const run = await launch({})
  const { app, win } = run

  try {
    const button = win.getByTestId('help-button')
    const guide = win.getByRole('dialog', { name: 'How to play' })

    await expect(button).toHaveAccessibleName('How to play')
    await expect(button).toHaveAttribute('aria-keyshortcuts', 'F1')
    await button.click()
    await expect(guide).toBeVisible()
    await expect(guide.getByRole('heading', { level: 3 })).toHaveText([
      'Pick your work apps',
      'Start a session',
      'Stay on task',
      'Finish to get paid',
      'Cash in partner bonuses',
      'Open capsules'
    ])
    // The numbers come from the game's own balance.
    const { secondsPerDrop: s, pullCost } = BALANCE
    const n: number = BALANCE.nuggetsPerDrop
    await expect(guide).toContainText(
      `Every ${s}\u00a0s in your work apps puts ${n}\u00a0nugget${n === 1 ? '' : 's'} at stake`
    )
    await expect(guide).toContainText(
      `costs ${pullCost}\u00a0nuggets and holds one of 64 Nuggetmon`
    )
    await expect(guide.getByRole('list', { name: 'Shortcuts' })).toContainText('Ctrl+M Mute')

    // Escape closes it and hands focus back to the button.
    await win.keyboard.press('Escape')
    await expect(guide).toBeHidden()
    await expect(button).toBeFocused()

    // F1 opens it from anywhere, "Got it" closes it.
    await win.getByTestId('nav-collection').focus()
    await win.keyboard.press('F1')
    await expect(guide).toBeVisible()
    await win.getByTestId('guide-close').click()
    await expect(guide).toBeHidden()
    await expect(win.getByTestId('nav-collection')).toBeFocused()

    // The whole guide fits the smallest window without scrolling.
    await resizeMainWindow(app, 980, 660)
    await win.keyboard.press('F1')
    await expect(guide).toBeVisible()
    const fits = await guide.evaluate((el) => el.scrollHeight <= el.clientHeight)
    expect(fits).toBe(true)
    await expect(win.getByTestId('guide-close')).toBeInViewport()
  } finally {
    await run.close()
  }
})
