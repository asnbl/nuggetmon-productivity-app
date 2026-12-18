import { describe, expect, it } from 'vitest'
import {
  appKeyFor,
  classify,
  missesKeywords,
  normalizeAppKey,
  webAppKey,
  type WindowSnapshot
} from '../../src/main/game/classify'
import type { AllowedApp } from '@shared/types'
import { CODE_APP } from './helpers'

const win = (overrides: Partial<WindowSnapshot> = {}): WindowSnapshot => ({
  title: 'index.ts - nuggetmon - Visual Studio Code',
  appKey: CODE_APP.key,
  appName: 'Visual Studio Code',
  appPath: CODE_APP.path,
  processId: 42,
  ...overrides
})

const CHROME: AllowedApp = {
  key: 'c:\\chrome\\chrome.exe',
  name: 'Google Chrome',
  path: 'C:\\Chrome\\chrome.exe',
  keywords: ['docs', 'github']
}

const ctx = { allowlist: [CODE_APP, CHROME], isSelf: (w: WindowSnapshot) => w.processId === 1 }

const EXPLORER = 'C:\\Windows\\explorer.exe'
const EDGE = 'c:\\program files (x86)\\microsoft\\edge\\application\\msedge.exe'

describe('classify', () => {
  it('treats no active window as neutral', () => {
    expect(classify(undefined, ctx)).toBe('neutral')
  })

  it("treats Nuggetmon's own windows as neutral", () => {
    expect(classify(win({ processId: 1, appKey: 'electron' }), ctx)).toBe('neutral')
  })

  it('is on-task in an allowed app', () => {
    expect(classify(win(), ctx)).toBe('on')
  })

  it('is off-task anywhere else', () => {
    expect(classify(win({ appKey: 'c:\\games\\game.exe', title: 'Game' }), ctx)).toBe('off')
  })

  it('honours per-app title keywords (case-insensitive)', () => {
    const chrome = (title: string): WindowSnapshot =>
      win({ appKey: CHROME.key, appName: 'Google Chrome', title })
    expect(classify(chrome('Quarterly plan - Google Docs - Chrome'), ctx)).toBe('on')
    expect(classify(chrome('PR #12 · GitHub'), ctx)).toBe('on')
    expect(classify(chrome('Funny cats - YouTube'), ctx)).toBe('off')
  })

  it('treats the Windows shell as neutral, but not File Explorer folders', () => {
    const shell = (appPath: string, title: string): WindowSnapshot =>
      win({ appKey: appPath.toLowerCase(), appName: 'Shell', appPath, title })
    const withExplorer = {
      ...ctx,
      allowlist: [
        ...ctx.allowlist,
        { key: EXPLORER.toLowerCase(), name: 'File Explorer', path: EXPLORER, keywords: [] }
      ]
    }
    // The taskbar, the desktop and alt-tab all belong to explorer.exe.
    for (const title of ['', 'Program Manager', 'Task Switching']) {
      expect(classify(shell(EXPLORER, title), ctx)).toBe('neutral')
      expect(classify(shell(EXPLORER, title), withExplorer)).toBe('neutral')
    }
    expect(
      classify(shell('C:\\Windows\\SystemApps\\StartMenuExperienceHost.exe', 'Start'), ctx)
    ).toBe('neutral')
    expect(classify(shell('C:\\Windows\\ShellHost.exe', 'Quick settings'), ctx)).toBe('neutral')
    expect(classify(shell('C:\\Windows\\SystemApps\\LockApp.exe', 'Lock screen'), ctx)).toBe(
      'neutral'
    )

    const folder = shell(EXPLORER, 'Downloads - File Explorer')
    expect(classify(folder, ctx)).toBe('off')
    expect(classify(folder, withExplorer)).toBe('on')
  })

  it('tells installed web apps apart from their browser', () => {
    const instagram: AllowedApp = {
      key: webAppKey(EDGE, 'Instagram'),
      name: 'Instagram',
      path: EDGE,
      keywords: []
    }
    const app = (name: string): WindowSnapshot =>
      win({ appKey: webAppKey(EDGE, name), appName: name, appPath: EDGE, title: name })
    const withInstagram = { ...ctx, allowlist: [instagram] }
    expect(classify(app('Instagram'), withInstagram)).toBe('on')
    // The name comes from the title, which can run on past the app's name.
    expect(classify(app('Instagram photo by someone'), withInstagram)).toBe('on')
    expect(classify(app('Instagrammer'), withInstagram)).toBe('off')
    expect(classify(app('Netflix'), withInstagram)).toBe('off')
    expect(
      classify(win({ appKey: EDGE, title: 'Instagram - Microsoft Edge' }), withInstagram)
    ).toBe('off')
  })

  it('lets an allowed browser keep covering windows split off from it', () => {
    const edge: AllowedApp = { key: EDGE, name: 'Microsoft Edge', path: EDGE, keywords: ['docs'] }
    const split = (title: string): WindowSnapshot =>
      win({ appKey: webAppKey(EDGE, title), appName: title, appPath: EDGE, title })
    const withEdge = { ...ctx, allowlist: [edge] }
    // A browser dialog in another language, or a web app opened from a docs page.
    expect(classify(split('Docs sign-in'), withEdge)).toBe('on')
    expect(classify(split('Netflix'), withEdge)).toBe('off')
    expect(missesKeywords(split('Netflix'), withEdge.allowlist)).toBe(true)
    // Once a web app is on the list itself, only its own entry applies.
    const netflix: AllowedApp = {
      key: webAppKey(EDGE, 'Netflix'),
      name: 'Netflix',
      path: EDGE,
      keywords: []
    }
    expect(classify(split('Netflix'), { ...ctx, allowlist: [edge, netflix] })).toBe('on')
  })
})

describe('missesKeywords', () => {
  const chrome = (title: string): WindowSnapshot =>
    win({ appKey: CHROME.key, appName: 'Google Chrome', title })

  it('is true only for a listed app whose title misses its keywords', () => {
    expect(missesKeywords(chrome('Funny cats - YouTube'), ctx.allowlist)).toBe(true)
    expect(missesKeywords(chrome('Quarterly plan - Google Docs'), ctx.allowlist)).toBe(false)
    expect(missesKeywords(win({ appKey: 'c:\\games\\game.exe' }), ctx.allowlist)).toBe(false)
    expect(missesKeywords(win(), ctx.allowlist)).toBe(false)
    expect(missesKeywords(undefined, ctx.allowlist)).toBe(false)
  })
})

describe('appKeyFor', () => {
  it('prefers the executable path and lower-cases it', () => {
    expect(appKeyFor({ path: 'C:\\Apps\\Code.exe', name: 'Code' })).toBe('c:\\apps\\code.exe')
  })

  it('falls back to the app name', () => {
    expect(appKeyFor({ path: '', name: 'Notepad' })).toBe('notepad')
    expect(appKeyFor(undefined)).toBe('unknown')
  })

  it('leaves out version folders', () => {
    expect(
      appKeyFor({ path: 'C:\\Users\\me\\AppData\\Local\\Discord\\app-1.0.9273\\Discord.exe' })
    ).toBe('c:\\users\\me\\appdata\\local\\discord\\discord.exe')
  })
})

describe('normalizeAppKey', () => {
  it('drops Squirrel app-<version> folders', () => {
    expect(
      normalizeAppKey('c:\\users\\me\\appdata\\local\\githubdesktop\\app-4.0.0\\githubdesktop.exe')
    ).toBe('c:\\users\\me\\appdata\\local\\githubdesktop\\githubdesktop.exe')
  })

  it('drops the version and architecture from MSIX package folders', () => {
    expect(
      normalizeAppKey(
        'C:\\Program Files\\WindowsApps\\SpotifyAB.SpotifyMusic_1.2.3.0_x64__zpdnekdrzrea0\\Spotify.exe'
      )
    ).toBe('c:\\program files\\windowsapps\\spotifyab.spotifymusic__zpdnekdrzrea0\\spotify.exe')
    expect(
      normalizeAppKey(
        'c:\\program files\\windowsapps\\contoso.notes_3.14.2.0_arm64__k2v9m4q7x1z3a\\app\\notes.exe'
      )
    ).toBe('c:\\program files\\windowsapps\\contoso.notes__k2v9m4q7x1z3a\\app\\notes.exe')
  })

  it('leaves other paths alone, and is safe to run twice', () => {
    const plain = 'c:\\program files\\vscode\\code.exe'
    expect(normalizeAppKey(plain)).toBe(plain)
    expect(normalizeAppKey('/Applications/Slack.app')).toBe('/applications/slack.app')
    const once = normalizeAppKey(
      'c:\\program files\\windowsapps\\spotifyab.spotifymusic_1.2.3.0_x64__zpdnekdrzrea0\\spotify.exe'
    )
    expect(normalizeAppKey(once)).toBe(once)
  })
})
