import { execFile } from 'node:child_process'
import { readFile, readdir } from 'node:fs/promises'
import path from 'node:path'
import { app, nativeImage } from 'electron'

/**
 * Icons for installed web apps (Netflix, Instagram...). Their windows belong to the browser, so
 * the exe's icon would be Edge's. Instead the icon comes from what the install left behind: a
 * Start Menu shortcut for apps installed from the browser, or the package's own logo for ones
 * from the Microsoft Store.
 */

const PACKAGES_KEY =
  'HKCU\\Software\\Classes\\Local Settings\\Software\\Microsoft\\Windows\\CurrentVersion\\AppModel\\Repository\\Packages'

/** Long enough for a cold registry read, short enough that the app picker never waits long. */
const LOOKUP_TIMEOUT_MS = 2500
/** How long the package list, shortcuts and misses are trusted, so a new install shows up. */
const REFRESH_MS = 60_000
const ICON_SIZE = 32

export interface PackageInfo {
  fullName: string
  displayName: string
  root: string
}

/**
 * Reads `reg query <Packages> /s` output: one block per key, a header line with the key path,
 * then indented `Name    REG_TYPE    Value` lines. Several outputs (one per `/v` value queried)
 * are merged by package. Only the packages themselves count, not their subkeys, and only those
 * whose display name is plain text (not an `@{...}` or `ms-resource:` reference that would
 * need the package's resources to read).
 */
export function parseRegPackages(...outputs: string[]): PackageInfo[] {
  const values = new Map<string, Map<string, string>>()
  for (const stdout of outputs) {
    let current: Map<string, string> | null = null
    for (const line of stdout.split(/\r?\n/)) {
      if (/^HKEY_/i.test(line)) {
        const marker = line.toLowerCase().lastIndexOf('\\packages\\')
        const fullName = marker < 0 ? '' : line.slice(marker + '\\packages\\'.length).trim()
        current = null
        if (fullName && !fullName.includes('\\')) {
          current = values.get(fullName) ?? new Map<string, string>()
          values.set(fullName, current)
        }
        continue
      }
      const value = /^\s+(\S+)\s+REG_\w+\s+(.*)$/.exec(line)
      if (current && value) current.set(value[1].toLowerCase(), value[2])
    }
  }
  const packages: PackageInfo[] = []
  for (const [fullName, v] of values) {
    const displayName = v.get('displayname')?.trim()
    const root = v.get('packagerootfolder')?.trim()
    if (!displayName || !root || displayName.startsWith('@')) continue
    if (/^ms-resource:/i.test(displayName)) continue
    packages.push({ fullName, displayName, root })
  }
  return packages
}

/** The `Square44x44Logo` path from an AppxManifest, relative to the package root. */
export function manifestLogo(xml: string): string | null {
  const match = /<(?:\w+:)?VisualElements\b[^>]*?\bSquare44x44Logo\s*=\s*"([^"]+)"/i.exec(xml)
  return match ? match[1] : null
}

const escapeRegExp = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/**
 * Picks the closest thing to a 32px, transparent taskbar icon among a logo's resource variants
 * (`Logo.targetsize-32_altform-unplated.png`, `Logo.scale-100.png`...). Unplated ones skip the
 * coloured tile; "lightunplated" ones are drawn for light backgrounds, so they come last.
 */
export function pickLogoFile(logoBaseName: string, fileNames: readonly string[]): string | null {
  const ext = path.extname(logoBaseName)
  const stem = logoBaseName.slice(0, logoBaseName.length - ext.length)
  const variant = new RegExp(`^${escapeRegExp(stem)}(?:\\.(.+))?${escapeRegExp(ext)}$`, 'i')
  let best: { name: string; rank: number[] } | null = null
  for (const name of fileNames) {
    const match = variant.exec(name)
    if (!match) continue
    const qualifiers = (match[1] ?? '').toLowerCase().split(/[_.]/).filter(Boolean)
    if (qualifiers.some((q) => q.startsWith('contrast-'))) continue
    const plating = qualifiers.includes('altform-lightunplated')
      ? 2
      : qualifiers.includes('altform-unplated')
        ? 0
        : 1
    const target = qualifiers.find((q) => q.startsWith('targetsize-'))
    const scale = qualifiers.find((q) => q.startsWith('scale-'))
    let rank: number[]
    if (target) {
      const size = Number(target.slice('targetsize-'.length))
      if (!(size >= 24 && size <= 48)) continue
      rank = [0, Math.abs(size - ICON_SIZE), plating]
    } else if (scale) {
      if (scale !== 'scale-100') continue
      rank = [1, 0, plating]
    } else if (qualifiers.length === 0) {
      rank = [2, 0, 0]
    } else {
      continue
    }
    if (!best || compareRanks(rank, best.rank) < 0) best = { name, rank }
  }
  return best?.name ?? null
}

function compareRanks(a: readonly number[], b: readonly number[]): number {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i]
  return 0
}

const normalizeName = (name: string): string => name.trim().toLowerCase()

/** Refreshed at most every REFRESH_MS: a fresh read for each Refresh click would be wasteful. */
function refreshing<T>(load: () => Promise<T>): () => Promise<T> {
  let cached: { at: number; value: Promise<T> } | null = null
  return () => {
    if (!cached || Date.now() - cached.at > REFRESH_MS) cached = { at: Date.now(), value: load() }
    return cached.value
  }
}

/** One registry value across every package: much quicker than dumping the whole key. */
const regValues = (name: string): Promise<string> =>
  new Promise((resolve) => {
    execFile(
      'reg',
      ['query', PACKAGES_KEY, '/s', '/v', name],
      { windowsHide: true, maxBuffer: 64 * 1024 * 1024 },
      (error, stdout) => resolve(error ? '' : stdout)
    )
  })

const packages = refreshing(async () =>
  parseRegPackages(
    ...(await Promise.all([regValues('DisplayName'), regValues('PackageRootFolder')]))
  )
)

async function findShortcuts(dir: string, found: Map<string, string>, depth = 0): Promise<void> {
  if (depth > 4) return
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => [])
  await Promise.all(
    entries.map(async (entry) => {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) return findShortcuts(full, found, depth + 1)
      if (!entry.name.toLowerCase().endsWith('.lnk')) return
      const name = normalizeName(entry.name.slice(0, -'.lnk'.length))
      if (!found.has(name)) found.set(name, full)
    })
  )
}

/** Start Menu shortcuts by lower-cased name, the user's own first. */
const shortcuts = refreshing(async () => {
  const found = new Map<string, string>()
  const startMenu = path.join('Microsoft', 'Windows', 'Start Menu', 'Programs')
  for (const base of [process.env.APPDATA, process.env.ProgramData]) {
    if (base) await findShortcuts(path.join(base, startMenu), found)
  }
  return found
})

async function packageLogo(pkg: PackageInfo): Promise<string | null> {
  const xml = await readFile(path.join(pkg.root, 'AppxManifest.xml'), 'utf8')
  const logo = manifestLogo(xml)
  if (!logo) return null
  const logoPath = path.join(pkg.root, ...logo.split(/[\\/]/))
  const folder = path.dirname(logoPath)
  const file = pickLogoFile(path.basename(logoPath), await readdir(folder))
  if (!file) return null
  const image = nativeImage.createFromPath(path.join(folder, file))
  return image.isEmpty() ? null : image.resize({ width: ICON_SIZE, height: ICON_SIZE }).toDataURL()
}

async function lookup(name: string): Promise<string | null> {
  const shortcut = (await shortcuts()).get(name)
  if (shortcut) {
    const image = await app.getFileIcon(shortcut, { size: 'normal' })
    if (!image.isEmpty()) return image.toDataURL()
  }
  for (const pkg of await packages()) {
    if (normalizeName(pkg.displayName) !== name) continue
    // An older version can linger with its files gone, so try each until one has a logo.
    const icon = await packageLogo(pkg).catch(() => null)
    if (icon) return icon
  }
  return null
}

interface CacheEntry {
  at: number
  icon: Promise<string | null>
  missed: boolean
}

const cache = new Map<string, CacheEntry>()

/**
 * The icon of the installed web app called `name`, as a data URL, or null if there is none to
 * be found. Never throws and never holds the app list up for long: a slow lookup reports null
 * now and is ready by the next Refresh. Misses are retried after a while in case the app was
 * installed since.
 */
export function webAppIcon(name: string): Promise<string | null> {
  if (process.platform !== 'win32') return Promise.resolve(null)
  const key = normalizeName(name)
  if (!key) return Promise.resolve(null)
  let entry = cache.get(key)
  if (!entry || (entry.missed && Date.now() - entry.at > REFRESH_MS)) {
    const fresh: CacheEntry = { at: Date.now(), icon: lookup(key).catch(() => null), missed: false }
    void fresh.icon.then((icon) => (fresh.missed = icon === null))
    cache.set(key, fresh)
    entry = fresh
  }
  let timer: NodeJS.Timeout | undefined
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), LOOKUP_TIMEOUT_MS)
  })
  return Promise.race([entry.icon, timeout]).finally(() => clearTimeout(timer))
}

/** Reads the package list and Start Menu ahead of time, so the first app list has icons. */
export function warmWebAppIcons(): void {
  if (process.platform !== 'win32') return
  void packages()
  void shortcuts()
}
