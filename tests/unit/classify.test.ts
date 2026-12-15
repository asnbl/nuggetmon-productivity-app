import { describe, expect, it } from 'vitest'
import { appKeyFor, classify, type WindowSnapshot } from '../../src/main/game/classify'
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
})

describe('appKeyFor', () => {
  it('prefers the executable path and lower-cases it', () => {
    expect(appKeyFor({ path: 'C:\\Apps\\Code.exe', name: 'Code' })).toBe('c:\\apps\\code.exe')
  })

  it('falls back to the app name', () => {
    expect(appKeyFor({ path: '', name: 'Notepad' })).toBe('notepad')
    expect(appKeyFor(undefined)).toBe('unknown')
  })
})
