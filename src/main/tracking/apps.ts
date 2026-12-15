import { app } from 'electron'
import type { AllowedApp, AppCandidate } from '@shared/types'
import type { WindowSnapshot } from '../game/classify'
import type { WindowSource } from './windowSource'

/** Background helpers that own a "window" but are never something you work in. */
const IGNORED_EXECUTABLES = new Set([
  'textinputhost.exe',
  'searchhost.exe',
  'shellexperiencehost.exe',
  'startmenuexperiencehost.exe',
  'lockapp.exe'
])

const iconCache = new Map<string, Promise<string | null>>()

function iconFor(exePath: string | null): Promise<string | null> {
  if (!exePath) return Promise.resolve(null)
  let icon = iconCache.get(exePath)
  if (!icon) {
    icon = app
      .getFileIcon(exePath, { size: 'normal' })
      .then((img) => (img.isEmpty() ? null : img.toDataURL()))
      .catch(() => null)
    iconCache.set(exePath, icon)
  }
  return icon
}

function isIgnored(win: WindowSnapshot): boolean {
  if (!win.title.trim()) return true
  const exe = win.appPath?.split(/[\\/]/).pop()?.toLowerCase() ?? ''
  if (IGNORED_EXECUTABLES.has(exe)) return true
  return exe === 'explorer.exe' && win.title === 'Program Manager'
}

/** Open apps (grouped from their windows) plus remembered apps that aren't running. */
export async function listAppCandidates(
  source: WindowSource,
  allowlist: readonly AllowedApp[],
  isSelf: (win: WindowSnapshot) => boolean
): Promise<AppCandidate[]> {
  let windows: WindowSnapshot[] = []
  try {
    windows = await source.list()
  } catch (error) {
    console.error('[apps] Could not list open windows', error)
  }

  const byKey = new Map<string, AppCandidate>()
  for (const win of windows) {
    if (isSelf(win) || isIgnored(win)) continue
    const existing = byKey.get(win.appKey)
    if (existing) {
      if (existing.titles.length < 5 && !existing.titles.includes(win.title)) {
        existing.titles.push(win.title)
      }
      continue
    }
    byKey.set(win.appKey, {
      key: win.appKey,
      name: win.appName,
      path: win.appPath,
      titles: [win.title],
      icon: null,
      running: true
    })
  }

  for (const allowed of allowlist) {
    if (byKey.has(allowed.key)) continue
    byKey.set(allowed.key, {
      key: allowed.key,
      name: allowed.name,
      path: allowed.path,
      titles: [],
      icon: null,
      running: false
    })
  }

  const candidates = [...byKey.values()]
  await Promise.all(
    candidates.map(async (c) => {
      c.icon = await iconFor(c.path)
    })
  )
  return candidates.sort(
    (a, b) => Number(b.running) - Number(a.running) || a.name.localeCompare(b.name)
  )
}
