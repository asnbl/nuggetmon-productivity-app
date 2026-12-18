import { expect, test } from '@playwright/test'
import { allowFakeFocusApp, launch } from './launch'

/**
 * The sound button in the header: volume and mute live in its panel, Ctrl+M mutes from
 * anywhere (even mid-typing), and the settings outlast a reload.
 */
test('sound settings: volume, mute, Ctrl+M, and they stick', async () => {
  const run = await launch({})
  const { win } = run

  try {
    const button = win.getByTestId('sound-button')
    const panel = win.getByTestId('sound-panel')
    const volume = win.getByTestId('volume')
    const mute = win.getByTestId('mute')

    await expect(button).toHaveAccessibleName('Sound')
    await expect(panel).toBeHidden()
    await button.click()
    await expect(panel).toBeVisible()
    await expect(volume).toHaveValue('60')
    await expect(panel).toContainText('60%')

    await volume.focus()
    await win.keyboard.press('ArrowLeft')
    await expect(volume).toHaveValue('59')
    await expect(panel).toContainText('59%')

    // Mute sits on the same row as the slider, as a speaker that says what it does.
    await expect(mute).toHaveAccessibleName('Mute')
    await expect(mute).toHaveAttribute('aria-keyshortcuts', 'Control+M')
    await expect(volume).toHaveAccessibleName('Volume')
    await mute.click()
    await expect(mute).toHaveAccessibleName('Unmute')
    await expect(button).toHaveAccessibleName('Sound (off)')

    // Escape closes the panel; Ctrl+M unmutes from the page.
    await win.keyboard.press('Escape')
    await expect(panel).toBeHidden()
    await win.keyboard.press('Control+m')
    await expect(button).toHaveAccessibleName('Sound')

    // A plain "m" in a text box is just typing; Ctrl+M still mutes from there.
    await allowFakeFocusApp(win)
    await expect(win.getByTestId('start-button')).toBeEnabled() // the tick has been saved
    await win.getByRole('button', { name: 'Title filter for Fake Focus App' }).click()
    const keywords = win.getByRole('textbox', { name: 'Title keywords for Fake Focus App' })
    await keywords.pressSequentially('team')
    await expect(keywords).toHaveValue('team')
    await expect(button).toHaveAccessibleName('Sound')
    await win.keyboard.press('Control+m')
    await expect(button).toHaveAccessibleName('Sound (off)')
    await expect(keywords).toHaveValue('team')

    // Moving the slider while muted turns the sound back on.
    await keywords.blur()
    await button.click()
    await volume.focus()
    await win.keyboard.press('ArrowRight')
    await expect(volume).toHaveValue('60')
    await expect(mute).toHaveAccessibleName('Mute')

    // Muted at 60% survives a reload.
    await mute.click()
    await win.reload()
    await expect(win.getByTestId('sound-button')).toHaveAccessibleName('Sound (off)')
    await win.getByTestId('sound-button').click()
    await expect(win.getByTestId('volume')).toHaveValue('60')
    await expect(win.getByTestId('mute')).toHaveAccessibleName('Unmute')
  } finally {
    await run.close()
  }
})
