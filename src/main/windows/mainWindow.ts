import { BrowserWindow, shell } from 'electron'
import { join } from 'node:path'
import icon from '../../../resources/icon.png?asset'

export const APP_ICON = icon

export const PRELOAD_PATH = join(__dirname, '../preload/index.js')

/** Loads one of the renderer's HTML entry points (Vite dev server in dev, files in prod). */
export function loadRenderer(win: BrowserWindow, page: 'index.html' | 'overlay.html'): void {
  const devUrl = process.env['ELECTRON_RENDERER_URL']
  if (devUrl) {
    void win.loadURL(new URL(page, devUrl.endsWith('/') ? devUrl : `${devUrl}/`).toString())
  } else {
    void win.loadFile(join(__dirname, '../renderer', page))
  }
}

export function createMainWindow(options: { isDev: boolean }): BrowserWindow {
  const win = new BrowserWindow({
    width: 1180,
    height: 820,
    minWidth: 980,
    minHeight: 700,
    show: false,
    title: 'Nuggetmon',
    backgroundColor: '#c3b1c8',
    icon,
    autoHideMenuBar: !options.isDev,
    webPreferences: {
      preload: PRELOAD_PATH,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false
    }
  })

  win.once('ready-to-show', () => win.show())

  // The UI never opens windows or navigates away; links to the web go to the browser.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (event, url) => {
    if (url !== win.webContents.getURL()) event.preventDefault()
  })

  loadRenderer(win, 'index.html')
  return win
}
