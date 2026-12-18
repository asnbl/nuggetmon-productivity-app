import fs from 'node:fs'
import path from 'node:path'
import { BALANCE, DEFAULT_SETTINGS } from '@shared/balance'
import { maxHpForLevel, xpForNextLevel, xpForSession } from '@shared/mons'
import { RENAMED_SPECIES, getSpecies } from '@shared/roster'
import type {
  Activity,
  AllowedApp,
  Alert,
  MonFate,
  OwnedMon,
  SaveData,
  SessionOutcome,
  SessionRecord,
  SessionState,
  Settings,
  Stats
} from '@shared/types'
import { MAX_KEYWORDS, MAX_KEYWORD_LENGTH, MAX_NICKNAME_LENGTH, clamp } from '@shared/util'
import { normalizeAppKey } from '../game/classify'
import {
  applyXp,
  createInitialSave,
  emptyStats,
  ensurePartner,
  type UidFactory
} from '../game/rules'

export type LoadOutcome = 'fresh' | 'loaded' | 'recovered-corrupt'

export interface SaveStoreOptions {
  now: () => number
  makeUid: UidFactory
  /** Debounce for disk writes. Tests pass 0 and call flush(). */
  writeDelayMs?: number
}

/**
 * Owns the save file. All changes go through `update`, which works on a copy and only
 * commits it if the mutator doesn't throw, so a failed command never half-applies.
 */
export class SaveStore {
  private data: SaveData
  private readonly listeners = new Set<(data: SaveData) => void>()
  private writeTimer: ReturnType<typeof setTimeout> | null = null
  private dirty = false

  constructor(
    private readonly filePath: string,
    private readonly options: SaveStoreOptions
  ) {
    this.data = createInitialSave(options.now(), options.makeUid)
  }

  load(): LoadOutcome {
    let raw: string
    try {
      raw = fs.readFileSync(this.filePath, 'utf8')
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
      this.data = createInitialSave(this.options.now(), this.options.makeUid)
      this.dirty = true
      this.flush()
      return 'fresh'
    }

    try {
      this.data = normalizeSave(JSON.parse(raw), this.options.now(), this.options.makeUid)
      return 'loaded'
    } catch (error) {
      const backup = this.filePath.replace(/\.json$/, '') + `.corrupt-${this.options.now()}.json`
      try {
        fs.renameSync(this.filePath, backup)
      } catch {
        // If we can't move it aside, overwriting it is still better than refusing to start.
      }
      console.error(`[save] Could not read ${this.filePath}; backed it up to ${backup}.`, error)
      this.data = createInitialSave(this.options.now(), this.options.makeUid)
      this.dirty = true
      this.flush()
      return 'recovered-corrupt'
    }
  }

  get(): Readonly<SaveData> {
    return this.data
  }

  update<T>(mutator: (draft: SaveData) => T): T {
    const draft = structuredClone(this.data)
    const result = mutator(draft)
    this.data = draft
    this.dirty = true
    this.scheduleWrite()
    for (const listener of this.listeners) listener(this.data)
    return result
  }

  /** Swap in a whole new save (dev "reset save"). */
  replace(data: SaveData): void {
    this.update((draft) => Object.assign(draft, structuredClone(data)))
  }

  subscribe(listener: (data: SaveData) => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  /** Writes pending changes to disk right now (used on quit). */
  flush(): void {
    if (this.writeTimer) {
      clearTimeout(this.writeTimer)
      this.writeTimer = null
    }
    if (!this.dirty) return
    writeFileAtomic(this.filePath, JSON.stringify(this.data, null, 2))
    this.dirty = false
  }

  private scheduleWrite(): void {
    const delay = this.options.writeDelayMs ?? 300
    if (delay <= 0) {
      this.flush()
      return
    }
    if (this.writeTimer) return
    this.writeTimer = setTimeout(() => {
      this.writeTimer = null
      try {
        this.flush()
      } catch (error) {
        console.error('[save] Failed to write save file', error)
      }
    }, delay)
  }
}

/** Write to a temp file and rename over the target so a crash never leaves half a file. */
export function writeFileAtomic(filePath: string, contents: string): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true })
  const tmp = `${filePath}.tmp`
  fs.writeFileSync(tmp, contents, 'utf8')
  try {
    fs.renameSync(tmp, filePath)
  } catch {
    // Windows can refuse the rename while another process (e.g. antivirus) has the file open.
    fs.writeFileSync(filePath, contents, 'utf8')
    fs.rmSync(tmp, { force: true })
  }
}

// ---------------------------------------------------------------------------------------
// Validation. Lenient on purpose: unknown or broken fields fall back to defaults instead of
// throwing away the player's collection. Only unparseable or non-object data is "corrupt".
// ---------------------------------------------------------------------------------------

type Obj = Record<string, unknown>

const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)
const num = (v: unknown, fallback: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? v : fallback
const int = (v: unknown, fallback: number, min = 0, max = Number.MAX_SAFE_INTEGER): number =>
  clamp(Math.round(num(v, fallback)), min, max)
const str = (v: unknown): string | null => (typeof v === 'string' ? v : null)

const OUTCOMES: SessionOutcome[] = ['completed', 'failed', 'gave-up', 'cancelled', 'interrupted']
const ACTIVITIES: Activity[] = ['on', 'off', 'neutral']
const ALERTS: Alert[] = ['none', 'warning', 'hurting']

export function normalizeSave(input: unknown, now: number, makeUid: UidFactory): SaveData {
  if (!isObj(input)) throw new Error('Save data is not an object')
  const raw = renameSpecies(input)
  if (raw.version !== undefined && raw.version !== 1) {
    throw new Error(`Unsupported save version ${String(raw.version)}`)
  }

  const history = (Array.isArray(raw.history) ? raw.history : [])
    .map(normalizeRecord)
    .filter((r): r is SessionRecord => r !== null)
    .slice(0, BALANCE.historyLimit)

  // Uids must be unique: release and partner lookups act on the first match.
  const seenUids = new Set<string>()
  const mons = (Array.isArray(raw.mons) ? raw.mons : [])
    .map((m) => normalizeMon(m, now))
    .filter((m): m is OwnedMon => m !== null && !seenUids.has(m.uid) && !!seenUids.add(m.uid))
  // `caught` arrived together with levels, so a save without it has never been given its XP.
  if (raw.caught === undefined) backfillBonds(mons, history)

  const discovered = new Set(
    (Array.isArray(raw.discovered) ? raw.discovered : []).filter(
      (id): id is string => typeof id === 'string' && getSpecies(id) !== undefined
    )
  )
  for (const mon of mons) discovered.add(mon.speciesId)
  const caught = normalizeCaught(raw.caught, mons, discovered)
  for (const id of Object.keys(caught)) discovered.add(id)

  const save: SaveData = {
    version: 1,
    createdAt: num(raw.createdAt, now),
    nuggets: int(raw.nuggets, 0),
    mons,
    partnerUid: str(raw.partnerUid),
    discovered: [...discovered],
    caught,
    discoveredAt: normalizeDiscoveredAt(raw.discoveredAt, raw.mons, discovered),
    allowlist: (Array.isArray(raw.allowlist) ? raw.allowlist : [])
      .map(normalizeAllowedApp)
      .filter((a): a is AllowedApp => a !== null),
    settings: normalizeSettings(raw.settings),
    stats: normalizeStats(raw.stats),
    history,
    activeSession: normalizeSession(raw.activeSession)
  }

  ensurePartner(save, now, makeUid)
  return save
}

/**
 * Moves everything a save holds about a swapped-out species to its replacement (see
 * `RENAMED_SPECIES`), so the player's copies, Nuggetdex entry and catch count carry over instead
 * of being dropped as unknown.
 */
function renameSpecies(raw: Obj): Obj {
  const to = (id: unknown): unknown => (typeof id === 'string' ? (RENAMED_SPECIES[id] ?? id) : id)
  const withSpecies = (list: unknown): unknown =>
    Array.isArray(list)
      ? list.map((item) => (isObj(item) ? { ...item, speciesId: to(item.speciesId) } : item))
      : list
  const byId = (record: unknown, merge: (a: number, b: number) => number): unknown => {
    if (!isObj(record)) return record
    const out: Obj = {}
    for (const [id, value] of Object.entries(record)) {
      const key = to(id) as string
      out[key] =
        key in out && typeof value === 'number' && typeof out[key] === 'number'
          ? merge(out[key] as number, value)
          : value
    }
    return out
  }
  return {
    ...raw,
    mons: withSpecies(raw.mons),
    history: withSpecies(raw.history),
    discovered: Array.isArray(raw.discovered) ? raw.discovered.map(to) : raw.discovered,
    caught: byId(raw.caught, (a, b) => a + b),
    discoveredAt: byId(raw.discoveredAt, Math.min)
  }
}

function normalizeMon(raw: unknown, now: number): OwnedMon | null {
  if (!isObj(raw)) return null
  const uid = str(raw.uid)
  const speciesId = str(raw.speciesId)
  if (!uid || !speciesId || !getSpecies(speciesId)) return null
  const level = int(raw.level, 1, 1, BALANCE.maxLevel)
  // XP is progress into the current level, so it can't reach the next one (and is 0 at the cap).
  const xp = level >= BALANCE.maxLevel ? 0 : int(raw.xp, 0, 0, xpForNextLevel(level) - 1)
  let maxHp = int(raw.maxHp, maxHpForLevel(level), 1)
  let hp = int(raw.hp, maxHp, 0, maxHp)
  // Lv X once stopped at 190. Older maxed Nuggetmon get the extra max HP, and the living the HP.
  if (level >= BALANCE.maxLevel && maxHp < maxHpForLevel(level)) {
    if (hp > 0) hp += maxHpForLevel(level) - maxHp
    maxHp = maxHpForLevel(level)
  }
  let diedAt = raw.diedAt === null || raw.diedAt === undefined ? null : num(raw.diedAt, now)
  if (hp <= 0 && diedAt === null) diedAt = now
  // A claim can't be in the future: if the clock went back, it counts from now.
  const claimed = num(raw.bonusClaimedAt, 0)
  const nickname = str(raw.nickname)?.trim().slice(0, MAX_NICKNAME_LENGTH) || null
  return {
    uid,
    speciesId,
    nickname,
    hp,
    maxHp,
    obtainedAt: num(raw.obtainedAt, now),
    sessionsCompleted: int(raw.sessionsCompleted, 0),
    level,
    xp,
    focusSeconds: Math.max(0, num(raw.focusSeconds, 0)),
    bonusClaimedAt: claimed > 0 ? Math.min(claimed, now) : null,
    favorite: raw.favorite === true,
    diedAt,
    fate: diedAt === null ? null : normalizeFate(raw.fate)
  }
}

/**
 * Gives a save from before levels existed the XP and time together its history earned, as if
 * levels had always been there. Max HP grows with the levels, but nobody is healed and HP stays
 * put: this is bookkeeping, not a reward. History is capped, so the oldest sessions may be missing.
 */
function backfillBonds(mons: OwnedMon[], history: readonly SessionRecord[]): void {
  const byUid = new Map(mons.map((m) => [m.uid, m]))
  const earned = new Map<OwnedMon, number>()
  for (const record of history) {
    const mon = byUid.get(record.partnerUid)
    if (!mon || record.outcome === 'cancelled') continue
    const focused = Math.max(0, record.focusedSeconds)
    mon.focusSeconds += focused
    if (record.outcome === 'completed') {
      earned.set(mon, (earned.get(mon) ?? 0) + xpForSession(focused))
    }
  }
  for (const [mon, xp] of earned) applyXp(mon, xp, false)
}

/**
 * Times each species was caught: never fewer than the copies still owned, and at least once for
 * anything in the Nuggetdex. Before releasing existed nothing ever left the collection, so for an
 * older save counting what it owns gives the exact numbers.
 */
function normalizeCaught(
  raw: unknown,
  mons: readonly OwnedMon[],
  discovered: ReadonlySet<string>
): Record<string, number> {
  const caught: Record<string, number> = {}
  if (isObj(raw)) {
    for (const [id, count] of Object.entries(raw)) {
      const n = int(count, 0)
      if (n > 0 && getSpecies(id)) caught[id] = n
    }
  }
  const owned = new Map<string, number>()
  for (const mon of mons) owned.set(mon.speciesId, (owned.get(mon.speciesId) ?? 0) + 1)
  for (const [id, n] of owned) caught[id] = Math.max(caught[id] ?? 0, n)
  for (const id of discovered) caught[id] = Math.max(caught[id] ?? 0, 1)
  return caught
}

/**
 * When each Nuggetdex species was first found. A save from before dates were kept gets, once, the
 * oldest `obtainedAt` among the copies still on hand (fallen ones included). A species with none
 * left stays undated rather than being stamped with today, which would be wrong. The backfill only
 * runs while `discoveredAt` is missing, so a copy whose date was filled in on load never counts.
 */
function normalizeDiscoveredAt(
  raw: unknown,
  rawMons: unknown,
  discovered: ReadonlySet<string>
): Record<string, number> {
  const dates: Record<string, number> = {}
  if (raw !== undefined) {
    for (const [id, at] of Object.entries(isObj(raw) ? raw : {})) {
      const t = num(at, 0)
      if (t > 0 && discovered.has(id)) dates[id] = t
    }
    return dates
  }
  // Read from the stored mons: `normalizeMon` stamps a missing `obtainedAt` with today.
  for (const mon of Array.isArray(rawMons) ? rawMons : []) {
    if (!isObj(mon)) continue
    const id = str(mon.speciesId)
    const at = num(mon.obtainedAt, 0)
    if (!id || !discovered.has(id) || at <= 0) continue
    dates[id] = Math.min(dates[id] ?? Infinity, at)
  }
  return dates
}

function normalizeFate(raw: unknown): MonFate | null {
  if (!isObj(raw)) return null
  const outcome = raw.outcome as SessionOutcome
  if (!OUTCOMES.includes(outcome)) return null
  const app = str(raw.app)?.trim() || null
  return { outcome, app }
}

/**
 * Keys from older saves still carry version folders, so they are migrated with
 * `normalizeAppKey`. Two versions of one app then share a key; this runs from `Array.map`
 * and sees the whole list, so the first of them takes the others' keywords too. Before, any
 * one entry matching was enough, so an entry without keywords still allows every window.
 */
function normalizeAllowedApp(raw: unknown, index: number, list: unknown[]): AllowedApp | null {
  const keyOf = (entry: unknown): string =>
    isObj(entry) ? normalizeAppKey(str(entry.key) ?? '') : ''
  const key = keyOf(raw)
  if (!isObj(raw) || !key) return null
  if (list.slice(0, index).some((earlier) => keyOf(earlier) === key)) return null
  const keywordsOf = (entry: Record<string, unknown>): string[] =>
    (Array.isArray(entry.keywords) ? entry.keywords : [])
      .filter((k): k is string => typeof k === 'string')
      .map((k) => k.trim().toLowerCase().slice(0, MAX_KEYWORD_LENGTH))
      .filter(Boolean)
  const lists = list
    .filter((entry) => keyOf(entry) === key)
    .filter(isObj)
    .map(keywordsOf)
  const keywords = lists.some((words) => words.length === 0)
    ? []
    : [...new Set(lists.flat())].slice(0, MAX_KEYWORDS)
  return { key, name: str(raw.name) || key, path: str(raw.path), keywords }
}

function normalizeSettings(raw: unknown): Settings {
  const s = isObj(raw) ? raw : {}
  return {
    focusMinutes: int(
      s.focusMinutes,
      DEFAULT_SETTINGS.focusMinutes,
      BALANCE.minFocusMinutes,
      BALANCE.maxFocusMinutes
    )
  }
}

function normalizeStats(raw: unknown): Stats {
  const s = isObj(raw) ? raw : {}
  const base = emptyStats()
  return {
    totalFocusSeconds: num(s.totalFocusSeconds, base.totalFocusSeconds),
    sessionsCompleted: int(s.sessionsCompleted, base.sessionsCompleted),
    sessionsFailed: int(s.sessionsFailed, base.sessionsFailed),
    sessionsAbandoned: int(s.sessionsAbandoned, base.sessionsAbandoned),
    pulls: int(s.pulls, base.pulls),
    nuggetsEarned: int(s.nuggetsEarned, base.nuggetsEarned),
    released: int(s.released, base.released)
  }
}

function normalizeRecord(raw: unknown): SessionRecord | null {
  if (!isObj(raw)) return null
  const id = str(raw.id)
  const outcome = raw.outcome as SessionOutcome
  if (!id || !OUTCOMES.includes(outcome)) return null
  return {
    id,
    startedAt: num(raw.startedAt, 0),
    endedAt: num(raw.endedAt, 0),
    plannedSeconds: num(raw.plannedSeconds, 0),
    elapsedSeconds: num(raw.elapsedSeconds, 0),
    focusedSeconds: num(raw.focusedSeconds, 0),
    outcome,
    nuggetsEarned: int(raw.nuggetsEarned, 0),
    partnerUid: str(raw.partnerUid) ?? '',
    speciesId: str(raw.speciesId) ?? 'nugget',
    hpLost: int(raw.hpLost, 0)
  }
}

function normalizeSession(raw: unknown): SessionState | null {
  if (!isObj(raw)) return null
  const id = str(raw.id)
  const partnerUid = str(raw.partnerUid)
  const plannedSeconds = num(raw.plannedSeconds, 0)
  if (!id || !partnerUid || plannedSeconds <= 0) return null
  return {
    id,
    startedAt: num(raw.startedAt, 0),
    plannedSeconds,
    elapsedSeconds: num(raw.elapsedSeconds, 0),
    focusedSeconds: num(raw.focusedSeconds, 0),
    offTaskSeconds: num(raw.offTaskSeconds, 0),
    suspicion: num(raw.suspicion, 0),
    hurtSeconds: num(raw.hurtSeconds, 0),
    partnerUid,
    partnerHp: num(raw.partnerHp, BALANCE.maxHp),
    hpLost: num(raw.hpLost, 0),
    warned: raw.warned === true,
    activity: ACTIVITIES.includes(raw.activity as Activity)
      ? (raw.activity as Activity)
      : 'neutral',
    alert: ALERTS.includes(raw.alert as Alert) ? (raw.alert as Alert) : 'none'
  }
}
