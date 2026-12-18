import { describe, expect, it } from 'vitest'
import { friendlyAppName, identifyApp, webAppName } from '../../src/main/tracking/windowSource'

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
/** Edge's own titles hide a zero-width space inside its name. */
const EDGE_BRAND = 'Microsoft\u200b Edge'

describe('friendlyAppName', () => {
  it("uses the exe's description", () => {
    expect(friendlyAppName('Visual Studio Code', 'C:\\VSCode\\Code.exe')).toBe('Visual Studio Code')
  })

  it('names helper processes after the app they draw', () => {
    expect(
      friendlyAppName(
        'Steam Client WebHelper',
        'C:\\Program Files (x86)\\Steam\\bin\\cef\\cef.win7x64\\steamwebhelper.exe'
      )
    ).toBe('Steam')
    expect(friendlyAppName('Windows Explorer', 'C:\\Windows\\explorer.exe')).toBe('File Explorer')
  })

  it('falls back to the exe name for apps that call themselves Electron', () => {
    expect(friendlyAppName('Electron', 'C:\\Apps\\Obsidian.exe')).toBe('Obsidian')
    expect(friendlyAppName(undefined, undefined)).toBe('Unknown app')
  })
})

describe('webAppName', () => {
  it('names installed web apps from their window title', () => {
    expect(webAppName(EDGE, 'Netflix')).toBe('Netflix')
    expect(webAppName(EDGE, 'Instagram')).toBe('Instagram')
    expect(webAppName(EDGE, '(3) Instagram')).toBe('Instagram')
    expect(webAppName(EDGE, 'Instagram • Chats')).toBe('Instagram')
    expect(webAppName(CHROME, 'YouTube - Funny cats - YouTube')).toBe('YouTube')
  })

  it("leaves the browser's own windows alone", () => {
    expect(webAppName(EDGE, `New tab - ${EDGE_BRAND}`)).toBeNull()
    expect(webAppName(EDGE, `Inbox - Outlook and 7 more pages - Work - ${EDGE_BRAND}`)).toBeNull()
    expect(webAppName(CHROME, 'Funny cats - YouTube - Google Chrome')).toBeNull()
    expect(webAppName(CHROME, 'New Tab - Google Chrome (Incognito)')).toBeNull()
    expect(webAppName(CHROME, 'DevTools - localhost:5173/')).toBeNull()
    expect(webAppName(CHROME, 'Open')).toBeNull()
    expect(webAppName(CHROME, '')).toBeNull()
  })

  it('only applies to Chromium browsers', () => {
    expect(webAppName('C:\\Apps\\Godot.exe', 'Godot Engine - Project Manager')).toBeNull()
    expect(webAppName(null, 'Netflix')).toBeNull()
  })
})

describe('identifyApp', () => {
  it('keys a web app under its browser', () => {
    expect(identifyApp({ name: 'Microsoft Edge', path: EDGE }, 'Netflix')).toEqual({
      key: 'c:\\program files (x86)\\microsoft\\edge\\application\\msedge.exe|app:netflix',
      name: 'Netflix'
    })
    expect(identifyApp({ name: 'Microsoft Edge', path: EDGE }, `New tab - ${EDGE_BRAND}`)).toEqual({
      key: 'c:\\program files (x86)\\microsoft\\edge\\application\\msedge.exe',
      name: 'Microsoft Edge'
    })
  })

  it('keeps the same key across app updates', () => {
    const discord = (version: string): string =>
      identifyApp(
        {
          name: 'Discord',
          path: `C:\\Users\\me\\AppData\\Local\\Discord\\app-${version}\\Discord.exe`
        },
        'Friends - Discord'
      ).key
    expect(discord('1.0.9273')).toBe(discord('1.0.9301'))
  })
})
