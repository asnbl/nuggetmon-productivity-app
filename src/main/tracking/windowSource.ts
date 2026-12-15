import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { appKeyFor, type WindowSnapshot } from '../game/classify'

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

/** Electron apps often report their name as just "Electron"; the exe name is friendlier. */
export function friendlyAppName(name: string | undefined, exePath: string | undefined): string {
  const trimmed = name?.trim()
  if (trimmed && trimmed.toLowerCase() !== 'electron') return trimmed
  // win32.basename splits on both "\" and "/", so it handles macOS/Linux paths too.
  if (exePath) return path.win32.basename(exePath).replace(/\.(exe|app)$/i, '')
  return trimmed || 'Unknown app'
}

function toSnapshot(raw: RawWindow): WindowSnapshot {
  return {
    title: raw.title ?? '',
    appKey: appKeyFor(raw.owner),
    appName: friendlyAppName(raw.owner?.name, raw.owner?.path),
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
