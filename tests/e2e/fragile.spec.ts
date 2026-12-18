import { expect, test } from '@playwright/test'
import { allowFakeFocusApp, launch, resizeMainWindow } from './launch'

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
    await expect(dialog.getByRole('button', { name: 'Give up anyway' })).toBeVisible()
    // The safe choice has focus, and closing the dialog hands focus back.
    const keepGoing = dialog.getByRole('button', { name: 'Keep going' })
    await expect(keepGoing).toBeFocused()
    await shot(win, 'fatal-give-up')
    await keepGoing.click()
    await expect(dialog).toBeHidden()
    await expect(giveUp).toBeFocused()
    await expect(win.getByTestId('session-status')).toContainText('On task')

    // Going through with it: the death gets its own screen, with the plaque it will have in
    // the Memorial and a quiet way out.
    await giveUp.click()
    await dialog.getByRole('button', { name: 'Give up anyway' }).click()
    const result = win.getByTestId('result-modal')
    await expect(result).toContainText('Gone for good')
    await expect(win.getByTestId('result-epitaph')).toHaveText('Lost when you gave up')
    await expect(result).toContainText('Look after the next one for me.')
    await expect(win.getByTestId('result-successor')).toHaveText(
      'A wild Nugget wandered in to keep watch.'
    )
    await expect(win.getByRole('button', { name: 'Say goodbye' })).toBeFocused()
    await win.waitForTimeout(1000) // let the slow fade finish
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
    await expect(win.getByTestId('partner-note')).toContainText(
      "Nugget fell last session… I'm new here"
    )
  } finally {
    await run.close()
  }
})

/** Running out of HP off task: the ending names the app that did it, as the Memorial will. */
test('an off-task death names the app that did it', async () => {
  const run = await launch(
    { NUGGETMON_FAKE_ACTIVE_APP: 'fake:distraction', NUGGETMON_TIME_SCALE: '20' },
    {
      save: {
        nuggets: 0,
        mons: [
          { uid: 'weak', speciesId: 'kirby', hp: 5, sessionsCompleted: 3 },
          { uid: 'spare', speciesId: 'chao', hp: 80 }
        ],
        partnerUid: 'weak'
      }
    }
  )
  const { win, shot } = run

  try {
    await allowFakeFocusApp(win)
    await win.getByTestId('start-button').click()
    const result = win.getByRole('dialog', { name: 'Kirby has left you' })
    await expect(result).toBeVisible({ timeout: 15_000 })
    await expect(win.getByTestId('result-epitaph')).toHaveText('Lost to Fake Distraction')
    await expect(result).toContainText('We finished 3 sessions together.')
    await expect(result).toContainText('Look after the next one for me.')
    await expect(win.getByTestId('result-successor')).toHaveText('Chao will keep watch now.')
    await win.waitForTimeout(1000) // let the slow fade finish
    // A stray click on the dimmed room doesn't throw the ending away.
    await win.mouse.click(12, 400)
    await expect(result).toBeVisible()
    await shot(win, 'fallen-off-task')

    await win.getByTestId('result-done').click()
    await expect(win.getByTestId('partner-note')).toContainText(
      "Kirby fell last session… I'll keep watch from now on."
    )
    await expect(win.getByTestId('partner-name')).toHaveText('Chao')
    await win.getByTestId('nav-collection').click()
    await win.getByRole('tab', { name: /Memorial/ }).click()
    await expect(win.getByTestId('epitaph')).toHaveText('Lost to Fake Distraction')
  } finally {
    await run.close()
  }
})

/** Choosing a partner is an informed choice, and a fragile one comes with a way out. */
test('the partner picker flags fragile partners and offers a spare', async () => {
  const day = (d: number): number => Date.UTC(2026, 10, d, 12)
  const run = await launch(
    {},
    {
      save: {
        nuggets: 0,
        mons: [
          { uid: 'fragile', speciesId: 'nugget', hp: 20, obtainedAt: day(1), sessionsCompleted: 7 },
          { uid: 'spare-a', speciesId: 'kirby', hp: 90, obtainedAt: day(8) },
          { uid: 'spare-b', speciesId: 'kirby', hp: 60, obtainedAt: day(12), sessionsCompleted: 1 }
        ],
        partnerUid: 'fragile'
      }
    }
  )
  const { app, win, shot } = run

  try {
    // Even at the smallest window, with the fragile note showing, Start and the rules fit.
    await resizeMainWindow(app, 980, 660)
    await allowFakeFocusApp(win)
    await expect(win.getByTestId('fragile-note')).toBeVisible()
    await expect(win.getByTestId('start-button')).toBeInViewport({ ratio: 1 })
    await expect(win.getByTestId('rules')).toBeInViewport({ ratio: 1 })

    await win.getByTestId('change-partner').click()
    const options = win.getByTestId('partner-option')
    await expect(options).toHaveCount(3)
    // The current partner comes first and is flagged; the two Kirbys can be told apart.
    await expect(options.first()).toContainText('Fragile')
    await expect(options.first()).toContainText('7 sessions')
    await expect(options.nth(1)).toContainText(/Joined Nov\.? 8 · 0 sessions/)
    await expect(options.nth(2)).toContainText(/Joined Nov\.? 12 · 1 session$/)
    await expect(options.nth(1)).not.toContainText('Fragile')
    await win.waitForTimeout(400) // let the dialog finish fading in
    await shot(win, 'partner-picker')

    await win.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click()
    await expect(win.getByRole('dialog')).toBeHidden()
    await expect(win.getByTestId('partner-name')).toHaveText('Nugget')

    // The fragile note offers the healthiest spare instead.
    const swap = win.getByTestId('switch-partner')
    await expect(swap).toHaveText('Switch to Kirby')
    await swap.click()
    await expect(win.getByTestId('partner-name')).toHaveText('Kirby')
    await expect(win.getByTestId('fragile-note')).toBeHidden()
    await expect.poll(() => run.readSave<{ partnerUid: string }>().partnerUid).toBe('spare-a')
  } finally {
    await run.close()
  }
})
