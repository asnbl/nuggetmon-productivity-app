import { BrowserWindow, screen } from 'electron'
import { IPC } from '@shared/ipc'
import type { OverlayView } from '@shared/types'
import { PRELOAD_PATH, loadRenderer } from './mainWindow'
import { OVERLAY_HEIGHT as HEIGHT, OVERLAY_WIDTH as WIDTH, overlayCorner } from './overlayPlacement'

/**
 * The "<Nuggetmon> is watching you!!" popup. It floats above everything (including
 * full-screen apps), never takes focus and ignores the mouse, so it can't interfere with
 * window tracking or with whatever you click on.
 */
export class OverlayWindow {
  private win: BrowserWindow | null = null
  private ready = false
  private view: OverlayView | null = null

  show(view: OverlayView | null): void {
    if (!view) {
      this.hide()
      return
    }
    const win = this.ensure()
    const wasHidden = this.view === null
    this.view = view
    if (!this.ready) return // did-finish-load will show it.
    win.webContents.send(IPC.overlayChanged, view)
    if (wasHidden || !win.isVisible()) {
      this.position(win)
      win.showInactive()
    }
  }

  hide(): void {
    if (this.view === null) return
    this.view = null
    if (this.win && !this.win.isDestroyed()) {
      this.win.webContents.send(IPC.overlayChanged, null)
      this.win.hide()
    }
  }

  destroy(): void {
    if (this.win && !this.win.isDestroyed()) this.win.destroy()
    this.win = null
    this.ready = false
  }

  private ensure(): BrowserWindow {
    if (this.win && !this.win.isDestroyed()) return this.win
    this.ready = false
    const win = new BrowserWindow({
      width: WIDTH,
      height: HEIGHT,
      show: false,
      frame: false,
      transparent: true,
      backgroundColor: '#00000000',
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      focusable: false,
      skipTaskbar: true,
      hasShadow: false,
      alwaysOnTop: true,
      title: 'Nuggetmon is watching',
      webPreferences: {
        preload: PRELOAD_PATH,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        backgroundThrottling: false
      }
    })
    win.setAlwaysOnTop(true, 'screen-saver')
    win.setIgnoreMouseEvents(true)
    if (process.platform === 'darwin') {
      win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
    }
    win.webContents.on('did-finish-load', () => {
      this.ready = true
      if (!this.view) return
      win.webContents.send(IPC.overlayChanged, this.view)
      this.position(win)
      win.showInactive()
    })
    win.on('closed', () => {
      if (this.win === win) {
        this.win = null
        this.ready = false
      }
    })
    loadRenderer(win, 'overlay.html')
    this.win = win
    return win
  }

  /**
   * A corner of whichever screen the mouse is on. On Windows that's the top right: the bottom
   * right is where Windows stacks its notification banners, and the app raises one at the
   * same moment as the popup, so they'd cover each other just as the countdown matters.
   */
  private position(win: BrowserWindow): void {
    const { workArea } = screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
    win.setBounds({
      ...overlayCorner(workArea, process.platform),
      width: WIDTH,
      height: HEIGHT
    })
  }
}
