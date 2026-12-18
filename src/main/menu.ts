import { Menu, type MenuItemConstructorOptions } from 'electron'

export interface DevActions {
  grantNuggets(): void
  healAll(): void
  hurtPartner(): void
  openSaveFolder(): void
  resetSave(): void
}

/**
 * The application menu. Packaged builds keep it minimal and, on Windows and Linux, hidden
 * until Alt is pressed (`autoHideMenuBar`), but they still need one: its roles are what make
 * Ctrl+= / Ctrl+− zoom work for people who need bigger text, and on macOS what make Cmd+C,
 * Cmd+V and Cmd+Q work at all. Dev builds add reload, DevTools and cheat buttons.
 */
export function appMenuTemplate(
  isDev: boolean,
  actions: DevActions,
  platform: NodeJS.Platform = process.platform
): MenuItemConstructorOptions[] {
  const mac: MenuItemConstructorOptions[] = platform === 'darwin' ? [{ role: 'appMenu' }] : []
  const zoom: MenuItemConstructorOptions[] = [
    { role: 'resetZoom' },
    { role: 'zoomIn' },
    { role: 'zoomOut' }
  ]

  if (!isDev) {
    return [...mac, { role: 'editMenu' }, { label: 'View', submenu: zoom }]
  }

  return [
    ...mac,
    { label: 'File', submenu: [{ role: 'quit' }] },
    { role: 'editMenu' },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { role: 'forceReload' },
        { role: 'toggleDevTools' },
        { type: 'separator' },
        ...zoom
      ]
    },
    {
      label: 'Developer',
      submenu: [
        { label: 'Grant 500 nuggets', click: actions.grantNuggets },
        { label: 'Heal all Nuggetmon', click: actions.healAll },
        { label: 'Hurt partner (−30 HP)', click: actions.hurtPartner },
        { type: 'separator' },
        { label: 'Open save folder', click: actions.openSaveFolder },
        { label: 'Reset save data…', click: actions.resetSave }
      ]
    }
  ]
}

export function buildAppMenu(isDev: boolean, actions: DevActions): Menu {
  return Menu.buildFromTemplate(appMenuTemplate(isDev, actions))
}
