import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { app, BrowserWindow, dialog, Menu, Notification, powerMonitor, shell } from 'electron'
import { BALANCE } from '@shared/balance'
import { IPC } from '@shared/ipc'
import { findMon, isAlive, monName } from '@shared/mons'
import { clamp } from '@shared/util'
import { normalizeAppKey, type WindowSnapshot } from './game/classify'
import { mulberry32 } from './game/gacha'
import { createInitialSave } from './game/rules'
import { registerIpc } from './ipc'
import { buildAppMenu } from './menu'
import { SessionController } from './session/controller'
import { SaveStore } from './store/saveStore'
import { listAppCandidates } from './tracking/apps'
import { warmWebAppIcons } from './tracking/webAppIcons'
import { createFakeWindowSource, createSystemWindowSource } from './tracking/windowSource'
import { buildView } from './view'
import { APP_ICON, createMainWindow } from './windows/mainWindow'
import { OverlayWindow } from './windows/overlayWindow'

const isDev = !app.isPackaged

// Lets tests (and curious developers) run against a throwaway save folder.
const userDataOverride = process.env['NUGGETMON_USER_DATA']
if (userDataOverride) app.setPath('userData', userDataOverride)

// Two copies would both track windows and fight over the save file.
if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  start()
}

function start(): void {
  let mainWindow: BrowserWindow | null = null
  let quitting = false

  app.on('second-instance', () => {
    if (!mainWindow) return
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.show()
    mainWindow.focus()
  })

  void app.whenReady().then(() => {
    app.setAppUserModelId(isDev ? process.execPath : 'com.nuggetmon.app')

    const now = (): number => Date.now()
    const makeUid = (): string => randomUUID()

    const store = new SaveStore(join(app.getPath('userData'), 'save.json'), { now, makeUid })
    const loadOutcome = store.load()

    // Dev-only knobs: speed sessions up, pretend a fixed app is always in front, or make
    // capsule pulls repeatable.
    const timeScale = isDev ? clamp(Number(process.env['NUGGETMON_TIME_SCALE']) || 1, 1, 600) : 1
    const fakeApp = isDev ? process.env['NUGGETMON_FAKE_ACTIVE_APP'] : undefined
    const rngSeed = isDev ? process.env['NUGGETMON_RNG_SEED'] : undefined
    const rng = rngSeed && Number.isInteger(+rngSeed) ? mulberry32(+rngSeed) : Math.random
    const windows = fakeApp ? createFakeWindowSource(fakeApp) : createSystemWindowSource()
    warmWebAppIcons()

    const selfExe = normalizeAppKey(process.execPath)
    const isSelf = (win: WindowSnapshot): boolean =>
      win.processId === process.pid || win.appKey === selfExe

    const overlay = new OverlayWindow()

    let broadcastQueued = false
    const broadcast = (): void => {
      if (broadcastQueued) return
      broadcastQueued = true
      setImmediate(() => {
        broadcastQueued = false
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send(IPC.stateChanged, getView())
        }
      })
    }

    const controller = new SessionController({
      store,
      windows,
      isSelf,
      system: fakeApp
        ? { isLocked: () => false, idleSeconds: () => 0 }
        : {
            isLocked: () => powerMonitor.getSystemIdleState(1) === 'locked',
            idleSeconds: () => powerMonitor.getSystemIdleTime()
          },
      now,
      makeUid,
      timeScale,
      hooks: {
        changed: broadcast,
        overlay: (view) => overlay.show(view),
        progress: (fraction, mode) => {
          if (!mainWindow || mainWindow.isDestroyed()) return
          if (mode === 'none') mainWindow.setProgressBar(-1)
          else mainWindow.setProgressBar(clamp(fraction, 0, 1), { mode })
        },
        notify: (title, body, options) => {
          if (!Notification.isSupported()) return
          const note = new Notification({ title, body, icon: APP_ICON, silent: options?.silent })
          // Clicking "Session complete!" should land you on the result it's announcing.
          note.on('click', () => {
            if (!mainWindow || mainWindow.isDestroyed()) return
            if (mainWindow.isMinimized()) mainWindow.restore()
            mainWindow.show()
            mainWindow.focus()
          })
          note.show()
        },
        escalated: () => {
          if (mainWindow && !mainWindow.isFocused()) mainWindow.flashFrame(true)
        }
      }
    })
    controller.recoverInterruptedSession()

    const getView = (): ReturnType<typeof buildView> =>
      buildView(store.get(), controller.view(), { isDev, timeScale, now: now() })

    store.subscribe(broadcast)

    registerIpc({
      store,
      controller,
      getView,
      listApps: () => listAppCandidates(windows, store.get().allowlist, isSelf),
      now,
      makeUid,
      rng
    })

    Menu.setApplicationMenu(
      buildAppMenu(isDev, {
        grantNuggets: () => store.update((d) => void (d.nuggets += 500)),
        healAll: () =>
          store.update((d) => {
            for (const mon of d.mons) if (isAlive(mon)) mon.hp = mon.maxHp
          }),
        hurtPartner: () => {
          if (controller.isSessionActive) return
          store.update((d) => {
            const mon = findMon(d, d.partnerUid)
            if (mon && mon.hp > 1) mon.hp = Math.max(1, mon.hp - 30)
          })
        },
        openSaveFolder: () => void shell.openPath(app.getPath('userData')),
        resetSave: () => {
          if (!mainWindow) return
          void dialog
            .showMessageBox(mainWindow, {
              type: 'warning',
              message: 'Reset all Nuggetmon save data?',
              detail: 'Your collection, nuggets and history will be wiped.',
              buttons: ['Cancel', 'Reset'],
              defaultId: 0,
              cancelId: 0,
              noLink: true
            })
            .then(({ response }) => {
              if (response !== 1) return
              controller.abortWithoutResult()
              store.replace(createInitialSave(now(), makeUid))
            })
        }
      })
    )

    const openMainWindow = (): void => {
      const win = createMainWindow({ isDev })
      mainWindow = win

      win.on('focus', () => win.flashFrame(false))

      // Closing the window mid-session is giving up, so ask first.
      win.on('close', (event) => {
        if (quitting || !controller.isSessionActive) return
        event.preventDefault()
        const session = controller.view().session
        const save = store.get()
        const partner = session ? findMon(save, session.partnerUid) : undefined
        const name = partner ? monName(partner) : 'Your partner'
        const free = (session?.freeCancelRemaining ?? 0) > 0
        void dialog
          .showMessageBox(win, {
            type: 'warning',
            title: 'Session in progress',
            message: free
              ? 'Cancel this session and quit?'
              : `Give up and quit? ${name} will lose ${BALANCE.giveUpDamage} HP.`,
            detail: free
              ? 'You only just started, so cancelling is free.'
              : 'The nuggets at stake will be lost too.',
            buttons: ['Minimize and keep focusing', free ? 'Cancel and quit' : 'Give up and quit'],
            defaultId: 0,
            cancelId: 0,
            noLink: true
          })
          .then(({ response }) => {
            if (response !== 1) {
              win.minimize()
              return
            }
            if (controller.isSessionActive) controller.giveUp()
            quitting = true
            app.quit()
          })
      })

      win.on('closed', () => {
        mainWindow = null
        overlay.destroy()
        if (process.platform !== 'darwin') app.quit()
      })

      if (loadOutcome === 'recovered-corrupt') {
        win.webContents.once('did-finish-load', () => {
          void dialog.showMessageBox(win, {
            type: 'error',
            message: 'Your save file was damaged.',
            detail:
              'A backup was kept next to it in the save folder, and a fresh save was started.',
            noLink: true
          })
        })
      }
    }

    openMainWindow()

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) openMainWindow()
    })

    app.on('before-quit', () => {
      // OS shutdown, Cmd+Q, etc. A running session is finalized as "interrupted" next launch.
      quitting = true
    })

    app.on('will-quit', () => {
      controller.dispose()
      overlay.destroy()
      store.flush()
    })
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })
}
