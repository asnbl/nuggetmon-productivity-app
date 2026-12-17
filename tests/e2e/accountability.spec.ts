import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { expect, test } from '@playwright/test'
import { allowFakeFocusApp, captureNotifications, launch } from './launch'

/**
 * The core loop: wander off → the partner warns you (overlay window) → it starts losing
 * HP → you come back and it calms down → giving up costs HP. The "foreground app" is read
 * from a file so the test can switch windows without touching the real desktop.
 */
test('your partner warns you, gets hurt, and calms down when you return', async () => {
  const foreground = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'nuggetmon-fg-')), 'app.txt')
  const focusOn = (key: string): void => fs.writeFileSync(foreground, key)
  focusOn('fake:focus-app')

  const run = await launch({
    NUGGETMON_FAKE_ACTIVE_APP: `@${foreground}`,
    NUGGETMON_TIME_SCALE: '4'
  })
  const { app, win, shot } = run
  const status = win.getByTestId('session-status')
  const overlayVisible = (): Promise<boolean> =>
    app.evaluate(({ BrowserWindow }) =>
      Boolean(
        BrowserWindow.getAllWindows()
          .find((w) => w.getTitle() === 'Nuggetmon is watching')
          ?.isVisible()
      )
    )

  try {
    const notifications = await captureNotifications(app)
    await allowFakeFocusApp(win)
    await win.getByTestId('start-button').click()
    await expect(status).toContainText('On task')

    // Wander off.
    focusOn('fake:distraction')
    await expect(status).toContainText('is watching you', { timeout: 10_000 })
    await expect.poll(overlayVisible).toBe(true)
    const overlay = app.windows().find((p) => p.url().includes('overlay.html'))!
    await expect(overlay.getByText('Nugget is watching you!!')).toBeVisible()
    await expect(overlay.getByText("Fake Distraction isn't on your list…")).toBeVisible()
    await shot(overlay, '8-overlay-warning')
    // The popup can't take focus, so a quiet notification says the same thing.
    await expect
      .poll(notifications)
      .toContainEqual(expect.objectContaining({ title: 'Nugget is watching you!!', silent: true }))

    await expect(status).toContainText('is losing HP', { timeout: 10_000 })
    await expect(overlay.getByText('Nugget is losing HP!')).toBeVisible()
    const hp = win.getByRole('meter', { name: "Nugget's HP" })
    await expect.poll(async () => Number(await hp.getAttribute('aria-valuenow'))).toBeLessThan(100)
    await expect
      .poll(notifications)
      .toContainEqual(expect.objectContaining({ title: 'Nugget is losing HP!', silent: false }))
    await shot(overlay, '9-overlay-hurting')
    await shot(win, '10-session-hurting')

    // Come back: the overlay disappears straight away, but suspicion lingers and the
    // screen says what a slip would cost until it has faded.
    focusOn('fake:focus-app')
    await expect(status).toContainText('On task')
    await expect.poll(overlayVisible).toBe(false)
    await expect(status).toContainText(/Still (furious|suspicious)/)
    await expect(win.getByTestId('danger-countdown')).toContainText('Calm again in')
    await expect(win.getByTestId('suspicion-label')).toContainText('calm in')

    // Slip again straight away: no fresh 10 s grace. (A fresh slip takes 3 ticks to warn.)
    focusOn('fake:distraction')
    await expect(status).toContainText(/is watching you|is losing HP/, { timeout: 2000 })
    focusOn('fake:focus-app')
    await expect(status).toContainText('On task')
    const hpAfterReturn = Number(await hp.getAttribute('aria-valuenow'))

    // Giving up after the free-cancel window costs HP on top.
    await expect(win.getByTestId('give-up')).toHaveText('Give up…', { timeout: 15_000 })
    await win.getByTestId('give-up').click()
    await win.getByRole('button', { name: 'Give up', exact: true }).click()
    await expect(win.getByTestId('result-modal')).toContainText('Session abandoned')
    // Each source of HP loss is listed on its own.
    const losses = win.getByTestId('result-losses')
    await expect(losses).toContainText('HP while off task')
    await expect(losses).toContainText('−25 HP for giving up')
    await win.waitForTimeout(400) // let the dialog finish popping in
    await shot(win, '11-gave-up')

    type Save = {
      mons: { hp: number }[]
      stats: { sessionsAbandoned: number }
      activeSession: unknown
    }
    // Saves are debounced, so give the write a moment to land.
    await expect.poll(() => run.readSave<Save>().stats.sessionsAbandoned).toBe(1)
    const save = run.readSave<Save>()
    expect(save.activeSession).toBeNull()
    expect(save.mons[0].hp).toBe(hpAfterReturn - 25)
  } finally {
    await run.close()
    fs.rmSync(path.dirname(foreground), { recursive: true, force: true })
  }
})
