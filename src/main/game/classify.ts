import type { Activity, AllowedApp } from '@shared/types'
import { isShellSurface } from '../tracking/shell'

/** The bits of a desktop window the game cares about. */
export interface WindowSnapshot {
  title: string
  appKey: string
  appName: string
  appPath: string | null
  processId: number
}

/**
 * Drops the version folders an installer puts in an app's path, so an allowed app keeps
 * matching after it updates itself:
 * - Squirrel (Discord, GitHub Desktop…): `…\discord\app-1.0.9273\discord.exe` becomes
 *   `…\discord\discord.exe`.
 * - MSIX (Store apps): `…\windowsapps\name_1.2.3.0_x64__publisherid\…` becomes
 *   `…\windowsapps\name__publisherid\…`.
 */
export function normalizeAppKey(key: string): string {
  return key
    .trim()
    .toLowerCase()
    .replace(/[\\/]app-\d+(?:\.\d+)*(?=[\\/])/g, '')
    .replace(
      /([\\/]windowsapps[\\/][^_\\/]+)_\d+(?:\.\d+)*_[^_\\/]+_[^_\\/]*_([^_\\/]+)(?=[\\/])/,
      '$1__$2'
    )
}

/** Stable identity for an app: its executable path if known, otherwise its name. */
export function appKeyFor(
  owner: { path?: string | null; name?: string | null } | undefined
): string {
  return normalizeAppKey(owner?.path?.trim() || owner?.name?.trim() || 'unknown')
}

const WEB_APP_SEPARATOR = '|app:'

/** An installed web app (a PWA such as Netflix in Edge) is keyed `<browser key>|app:<name>`. */
export function webAppKey(browserKey: string, name: string): string {
  return `${browserKey}${WEB_APP_SEPARATOR}${name.trim().toLowerCase()}`
}

export const isWebAppKey = (key: string): boolean => key.includes(WEB_APP_SEPARATOR)

/**
 * A web app is named from its window title, which always starts with the app's name but can
 * run on ("Instagram photo by …"), so an allowed web app also claims windows whose name
 * continues from its own.
 */
function isSameApp(win: WindowSnapshot, app: AllowedApp): boolean {
  if (win.appKey === app.key) return true
  return isWebAppKey(app.key) && win.appKey.startsWith(`${app.key} `)
}

export function matchesAllowedApp(win: WindowSnapshot, app: AllowedApp): boolean {
  if (!isSameApp(win, app)) return false
  const keywords = app.keywords.map((k) => k.trim().toLowerCase()).filter(Boolean)
  if (keywords.length === 0) return true
  const title = win.title.toLowerCase()
  return keywords.some((k) => title.includes(k))
}

/**
 * A window split off from its browser (an installed web app, or a browser dialog the split
 * can't tell apart from one) still belongs to that browser when the web app itself isn't on
 * the list, so allowing Edge or Chrome keeps covering everything they open.
 */
function asListed(win: WindowSnapshot, allowlist: readonly AllowedApp[]): WindowSnapshot {
  const cut = win.appKey.indexOf(WEB_APP_SEPARATOR)
  if (cut < 0 || allowlist.some((app) => isSameApp(win, app))) return win
  return { ...win, appKey: win.appKey.slice(0, cut) }
}

/** The window's app is on the list, but its title has none of that app's keywords. */
export function missesKeywords(
  window: WindowSnapshot | undefined,
  allowlist: readonly AllowedApp[]
): boolean {
  if (!window) return false
  const win = asListed(window, allowlist)
  const entries = allowlist.filter((app) => isSameApp(win, app))
  return entries.length > 0 && !entries.some((app) => matchesAllowedApp(win, app))
}

export interface ClassifyContext {
  allowlist: readonly AllowedApp[]
  /** True for Nuggetmon's own windows, which are neither work nor slacking. */
  isSelf: (win: WindowSnapshot) => boolean
}

export function classify(win: WindowSnapshot | undefined, ctx: ClassifyContext): Activity {
  if (!win) return 'neutral'
  if (ctx.isSelf(win) || isShellSurface(win)) return 'neutral'
  const listed = asListed(win, ctx.allowlist)
  return ctx.allowlist.some((app) => matchesAllowedApp(listed, app)) ? 'on' : 'off'
}
