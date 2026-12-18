import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { appKeyFor, webAppKey, type WindowSnapshot } from '../game/classify'

/** Where the session controller gets "what is the user looking at?" from. */
export interface WindowSource {
  active(): Promise<WindowSnapshot | undefined>
  list(): Promise<WindowSnapshot[]>
}

type GetWindows = typeof import('get-windows')
type RawWindow = NonNullable<Awaited<ReturnType<GetWindows['activeWindow']>>>

let getWindows: Promise<GetWindows> | null = null
// get-windows is ESM-only, so it is loaded lazily with a dynamic import.
const loadGetWindows = (): Promise<GetWindows> => (getWindows ??= import('get-windows'))

// win32.basename splits on both "\" and "/", so it handles macOS/Linux paths too.
const exeName = (exePath: string | null | undefined): string =>
  exePath ? path.win32.basename(exePath) : ''

/**
 * Processes whose file description isn't what people call the app: helpers that draw an
 * app's windows, and explorer.exe, which (outside the shell) is File Explorer.
 */
const FRIENDLY_NAMES: Record<string, string> = {
  'epicwebhelper.exe': 'Epic Games Launcher',
  'explorer.exe': 'File Explorer',
  'steamwebhelper.exe': 'Steam'
}

/**
 * What to call an app: a known name from the table above, else the exe's own description,
 * else the exe name (Electron apps often describe themselves as just "Electron").
 */
export function friendlyAppName(name: string | undefined, exePath: string | undefined): string {
  const exe = exeName(exePath)
  const known = FRIENDLY_NAMES[exe.toLowerCase()]
  if (known) return known
  const trimmed = name?.trim()
  if (trimmed && trimmed.toLowerCase() !== 'electron') return trimmed
  if (exe) return exe.replace(/\.(exe|app)$/i, '')
  return trimmed || 'Unknown app'
}

/**
 * Chromium browsers, and the brand in their own windows' titles: "Inbox - Google Chrome",
 * "New tab - Work - Microsoft Edge". A channel or "(Incognito)" can follow the brand.
 */
const CHROMIUM_BROWSERS: Record<string, readonly string[]> = {
  'brave.exe': ['brave'],
  'chrome.exe': ['google chrome', 'chromium'],
  'msedge.exe': ['microsoft edge'],
  'opera.exe': ['opera'],
  'vivaldi.exe': ['vivaldi']
}

/** Edge's titles hide a zero-width space between "Microsoft" and "Edge". */
const INVISIBLE = /[\u200b-\u200d\u2060\ufeff]/g
/** Brandless windows that are still the browser itself: its tools and file dialogs. */
const BROWSER_OWN_WINDOW = /^(devtools\b.*|picture in picture|open|save as|select folder)$/i
/** "(3) Instagram": an unread counter. */
const UNREAD_COUNT = /^\(\d+\+?\)\s*/
/** Where a title moves on from its first part: "Instagram • Chats", "Discord | #general". */
const TITLE_SEPARATOR = /\s+[-–—|•·]\s+/

/** The browser's own windows end in its brand ("… - Google Chrome"), or are titled just that. */
function carriesBrand(parts: string[], brands: readonly string[]): boolean {
  const lower = parts.map((part) => part.toLowerCase())
  if (lower.length === 1) return brands.includes(lower[0])
  return lower.slice(1).some((part) => brands.some((b) => part === b || part.startsWith(`${b} `)))
}

/**
 * The app's name if this window is an installed web app (Netflix or Instagram from the Store
 * are Edge windows), or null for anything else. Such windows belong to a Chromium browser
 * but lack its brand. Chromium titles them "<app name> - <page>" unless the page title
 * already starts with the app's name, so the first part of the title, minus any unread
 * counter, is the app.
 */
export function webAppName(exePath: string | null | undefined, title: string): string | null {
  const brands = CHROMIUM_BROWSERS[exeName(exePath).toLowerCase()]
  const clean = title.replace(INVISIBLE, '').trim()
  if (!brands || !clean || BROWSER_OWN_WINDOW.test(clean)) return null
  const parts = clean.split(TITLE_SEPARATOR)
  if (carriesBrand(parts, brands)) return null
  return parts[0].replace(UNREAD_COUNT, '').trim() || clean
}

/** Which app a window belongs to. An installed web app is its own app, not its browser. */
export function identifyApp(
  owner: { name?: string; path?: string } | undefined,
  title: string
): { key: string; name: string } {
  const key = appKeyFor(owner)
  const webApp = webAppName(owner?.path, title)
  if (webApp) return { key: webAppKey(key, webApp), name: webApp }
  return { key, name: friendlyAppName(owner?.name, owner?.path) }
}

function toSnapshot(raw: RawWindow): WindowSnapshot {
  const title = raw.title ?? ''
  const app = identifyApp(raw.owner, title)
  return {
    title,
    appKey: app.key,
    appName: app.name,
    appPath: raw.owner?.path || null,
    processId: raw.owner?.processId ?? -1
  }
}

export function createSystemWindowSource(): WindowSource {
  return {
    async active() {
      const { activeWindow } = await loadGetWindows()
      // We only need titles (for keyword rules), not browser URLs, so skip the macOS
      // accessibility prompt.
      const raw = await activeWindow({
        accessibilityPermission: false,
        screenRecordingPermission: true
      })
      return raw ? toSnapshot(raw) : undefined
    },
    async list() {
      const { openWindows } = await loadGetWindows()
      return (await openWindows()).map(toSnapshot)
    }
  }
}

const FAKE_APPS: Record<string, string> = {
  'fake:focus-app': 'Fake Focus App',
  'fake:distraction': 'Fake Distraction'
}

function fakeWindow(appKey: string): WindowSnapshot {
  const key = appKey.trim().toLowerCase()
  return {
    title: key === 'fake:distraction' ? 'Cat videos' : 'Pretend productive work',
    appKey: key,
    appName: FAKE_APPS[key] ?? key,
    appPath: null,
    processId: -42
  }
}

/**
 * Dev/e2e only, so tests don't depend on (or disturb) the real desktop.
 * - `NUGGETMON_FAKE_ACTIVE_APP=fake:focus-app` → that app is always in front.
 * - `NUGGETMON_FAKE_ACTIVE_APP=@C:\path\file.txt` → the file's contents name the app in
 *   front, re-read every tick, so a test can "switch windows" by rewriting the file.
 */
export function createFakeWindowSource(spec: string): WindowSource {
  const file = spec.startsWith('@') ? spec.slice(1) : null
  const current = async (): Promise<WindowSnapshot | undefined> => {
    if (!file) return fakeWindow(spec)
    const key = (await readFile(file, 'utf8').catch(() => '')).trim()
    return key ? fakeWindow(key) : undefined
  }
  return {
    active: current,
    list: async () => Object.keys(FAKE_APPS).map(fakeWindow)
  }
}
