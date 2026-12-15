import { Menu, type MenuItemConstructorOptions } from 'electron'

export interface DevActions {
  grantNuggets(): void
  healAll(): void
  hurtPartner(): void
  openSaveFolder(): void
  resetSave(): void
}

/** Packaged builds get no menu bar; dev builds get View tools and cheat buttons. */
export function buildAppMenu(isDev: boolean, actions: DevActions): Menu | null {
  if (!isDev) return null
  const template: MenuItemConstructorOptions[] = [
    ...(process.platform === 'darwin' ? [{ role: 'appMenu' as const }] : []),
    { label: 'File', submenu: [{ role: 'quit' }] },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { role: 'forceReload' },
        { role: 'toggleDevTools' },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' }
      ]
    },
    {
      label: 'Developer',
      submenu: [
        { label: 'Grant 500 nuggets', click: actions.grantNuggets },
        { label: 'Heal all Nuggetmon', click: actions.healAll },
        { label: 'Hurt partner (-30 HP)', click: actions.hurtPartner },
        { type: 'separator' },
        { label: 'Open save folder', click: actions.openSaveFolder },
        { label: 'Reset save data...', click: actions.resetSave }
      ]
    }
  ]
  return Menu.buildFromTemplate(template)
}
