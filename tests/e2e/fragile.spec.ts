import { expect, test } from '@playwright/test'
import { allowFakeFocusApp, launch } from './launch'

/** A partner low on HP is called out before a session, and a fatal give-up says so plainly. */
test('a fragile partner gets a fatal give-up warning', async () => {
  const run = await launch(
    { NUGGETMON_FAKE_ACTIVE_APP: 'fake:focus-app', NUGGETMON_TIME_SCALE: '60' },
    {
      save: {
        nuggets: 0,
        mons: [{ uid: 'fragile', speciesId: 'nugget', hp: 20 }],
        partnerUid: 'fragile'
      }
    }
  )
  const { win, shot } = run

  try {
    await expect(win.getByTestId('fragile-note')).toContainText('Nugget is fragile.')
    await allowFakeFocusApp(win)
    await win.getByTestId('start-button').click()

    const giveUp = win.getByTestId('give-up')
    await expect(giveUp).toHaveText('Give up…', { timeout: 15_000 })
    await giveUp.click()

    const dialog = win.getByRole('dialog')
    await expect(dialog).toContainText("Nugget won't survive this")
    await expect(dialog).toContainText('gone for good')
    await expect(dialog.getByRole('button', { name: 'Give up and lose Nugget' })).toBeVisible()
    // The safe choice has focus, and closing the dialog hands focus back.
    const keepGoing = dialog.getByRole('button', { name: 'Keep going' })
    await expect(keepGoing).toBeFocused()
    await shot(win, 'fatal-give-up')
    await keepGoing.click()
    await expect(dialog).toBeHidden()
    await expect(giveUp).toBeFocused()
    await expect(win.getByTestId('session-status')).toContainText('On task')

    // Going through with it: the death gets its own screen and a way to the Memorial.
    await giveUp.click()
    await dialog.getByRole('button', { name: 'Give up and lose Nugget' }).click()
    const result = win.getByTestId('result-modal')
    await expect(result).toContainText('Gone for good')
    await expect(result).toContainText('−20 HP for giving up')
    await shot(win, 'fallen')
    await win.getByTestId('result-memorial').click()
    await expect(win.getByRole('tab', { name: /Memorial/ })).toHaveAttribute(
      'aria-selected',
      'true'
    )
    await expect(win.getByTestId('memorial-plaque')).toContainText('Nugget')
    await expect(win.getByTestId('epitaph')).toHaveText('Lost when you gave up')
    await shot(win, 'memorial')

    // Back on the Focus page, the hand-over is explained where the next session starts.
    await win.getByTestId('nav-focus').click()
    await expect(win.getByTestId('partner-note')).toContainText('A fresh Nugget wandered in')
  } finally {
    await run.close()
  }
})
