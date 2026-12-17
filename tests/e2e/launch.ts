import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { _electron as electron, type ElectronApplication, type Page } from '@playwright/test'

export const SHOTS =
  process.env['NUGGETMON_SCREENSHOTS'] ?? path.join('test-results', 'screenshots')

export interface Launched {
  app: ElectronApplication
  win: Page
  userData: string
  shot(page: Page, name: string): Promise<Buffer>
  readSave<T>(): T
  close(): Promise<void>
}

/**
 * Launches the built app against a throwaway save folder with dev-only test knobs.
 * `save` seeds the save file first; missing fields are filled in by the app's loader.
 */
export async function launch(
  env: Record<string, string>,
  options: { save?: Record<string, unknown> } = {}
): Promise<Launched> {
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'nuggetmon-e2e-'))
  if (options.save) {
    fs.writeFileSync(
      path.join(userData, 'save.json'),
      JSON.stringify({ version: 1, ...options.save })
    )
  }
  const app = await electron.launch({
    // Silent: the app plays music, and tests shouldn't fill the room with it.
    args: ['.', '--mute-audio'],
    // Fake windows by default, so no test (or screenshot) ever sees the real desktop.
    env: {
      ...process.env,
      NUGGETMON_USER_DATA: userData,
      NUGGETMON_FAKE_ACTIVE_APP: 'fake:focus-app',
      ...env
    }
  })
  const win = await app.firstWindow()
  return {
    app,
    win,
    userData,
    shot: async (page, name) => {
      // The time-scale badge is a dev aid; it would only clutter the README screenshots.
      await page.addStyleTag({ content: '[data-testid="dev-badge"] { visibility: hidden; }' })
      return page.screenshot({ path: path.join(SHOTS, `${name}.png`) })
    },
    readSave: () => JSON.parse(fs.readFileSync(path.join(userData, 'save.json'), 'utf8')),
    close: async () => {
      await app.close()
      fs.rmSync(userData, { recursive: true, force: true })
    }
  }
}

export interface ShownNotification {
  title: string
  body: string
  silent: boolean
}

/**
 * Records system notifications instead of showing them, so tests can check them without
 * popping real toasts on the desktop. Returns a reader for what has been "shown" so far.
 */
export async function captureNotifications(
  app: ElectronApplication
): Promise<() => Promise<ShownNotification[]>> {
  await app.evaluate(({ Notification }) => {
    const store = globalThis as unknown as { shownNotifications: ShownNotification[] }
    store.shownNotifications = []
    Notification.prototype.show = function (this: Electron.Notification): void {
      store.shownNotifications.push({ title: this.title, body: this.body, silent: this.silent })
    }
  })
  return () =>
    app.evaluate(
      () =>
        (globalThis as unknown as { shownNotifications: ShownNotification[] }).shownNotifications
    )
}

/** Resizes the main window (outer size, like a user dragging it), e.g. to its minimum. */
export async function resizeMainWindow(
  app: ElectronApplication,
  width: number,
  height: number
): Promise<void> {
  await app.evaluate(
    ({ BrowserWindow }, [w, h]) => {
      const main = BrowserWindow.getAllWindows().find(
        (win) => win.getTitle() !== 'Nuggetmon is watching'
      )
      main?.setSize(w, h)
    },
    [width, height]
  )
}

/** Ticks the fake app in the productive-apps picker. */
export async function allowFakeFocusApp(win: Page): Promise<void> {
  const option = win.getByTestId('app-option').filter({ hasText: 'Fake Focus App' })
  await option.locator('input[type=checkbox]').check()
}
