import { describe, expect, it, vi } from 'vitest'
import type { MenuItemConstructorOptions } from 'electron'

vi.mock('electron', () => ({ Menu: {} }))
const { appMenuTemplate } = await import('../../src/main/menu')

const actions = {
  grantNuggets: () => {},
  healAll: () => {},
  hurtPartner: () => {},
  openSaveFolder: () => {},
  resetSave: () => {}
}

/** Every role in a menu, submenus included. */
function roles(items: MenuItemConstructorOptions[]): string[] {
  return items.flatMap((item) => [
    ...(item.role ? [item.role] : []),
    ...(Array.isArray(item.submenu) ? roles(item.submenu) : [])
  ])
}

describe('appMenuTemplate', () => {
  it('gives packaged builds editing and zoom, and nothing for developers', () => {
    const menu = appMenuTemplate(false, actions, 'win32')
    expect(roles(menu)).toEqual(['editMenu', 'resetZoom', 'zoomIn', 'zoomOut'])
    expect(menu.some((item) => item.label === 'Developer')).toBe(false)
  })

  it('adds the app menu on macOS, where Cmd+Q lives', () => {
    expect(roles(appMenuTemplate(false, actions, 'darwin'))[0]).toBe('appMenu')
  })

  it('keeps the developer tools in dev builds', () => {
    const menu = appMenuTemplate(true, actions, 'win32')
    expect(roles(menu)).toEqual(
      expect.arrayContaining(['editMenu', 'toggleDevTools', 'zoomIn', 'quit'])
    )
    expect(menu.some((item) => item.label === 'Developer')).toBe(true)
  })
})
