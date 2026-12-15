import type { Activity, AllowedApp } from '@shared/types'

/** The bits of a desktop window the game cares about. */
export interface WindowSnapshot {
  title: string
  appKey: string
  appName: string
  appPath: string | null
  processId: number
}

/** Stable identity for an app: its executable path if known, otherwise its name. */
export function appKeyFor(
  owner: { path?: string | null; name?: string | null } | undefined
): string {
  const raw = owner?.path?.trim() || owner?.name?.trim() || 'unknown'
  return raw.toLowerCase()
}

export function matchesAllowedApp(win: WindowSnapshot, app: AllowedApp): boolean {
  if (win.appKey !== app.key) return false
  const keywords = app.keywords.map((k) => k.trim().toLowerCase()).filter(Boolean)
  if (keywords.length === 0) return true
  const title = win.title.toLowerCase()
  return keywords.some((k) => title.includes(k))
}

export interface ClassifyContext {
  allowlist: readonly AllowedApp[]
  /** True for Nuggetmon's own windows, which are neither work nor slacking. */
  isSelf: (win: WindowSnapshot) => boolean
}

export function classify(win: WindowSnapshot | undefined, ctx: ClassifyContext): Activity {
  if (!win) return 'neutral'
  if (ctx.isSelf(win)) return 'neutral'
  return ctx.allowlist.some((app) => matchesAllowedApp(win, app)) ? 'on' : 'off'
}
