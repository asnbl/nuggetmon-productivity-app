import path from 'node:path'

/** Windows shell processes: nothing they show is an app you work (or slack) in. */
const SHELL_EXECUTABLES = new Set([
  'lockapp.exe',
  'searchapp.exe',
  'searchhost.exe',
  'shellexperiencehost.exe',
  'shellhost.exe',
  'startmenuexperiencehost.exe',
  'textinputhost.exe'
])

/**
 * explorer.exe is both the shell and File Explorer. Folder windows are titled after the
 * folder ("Downloads - File Explorer"); the shell's own windows have no title (the taskbar)
 * or one of these. The titles are the English ones, so on other display languages alt-tab
 * and friends count as File Explorer.
 */
const EXPLORER_SHELL_TITLES = new Set([
  '',
  'program manager',
  'task switching',
  'task view',
  'system tray overflow window.',
  'popuphost',
  'desktopwindowxamlsource'
])

/**
 * The taskbar, desktop, Start, search, alt-tab, notification centre, lock screen and the
 * like. You pass through them to switch apps, so they count as neither work nor slacking,
 * and they are never offered as an app to pick.
 */
export function isShellSurface(win: { appPath: string | null; title: string }): boolean {
  const exe = path.win32.basename(win.appPath ?? '').toLowerCase()
  if (SHELL_EXECUTABLES.has(exe)) return true
  return exe === 'explorer.exe' && EXPLORER_SHELL_TITLES.has(win.title.trim().toLowerCase())
}
