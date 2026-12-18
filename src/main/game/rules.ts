import { BALANCE, DEFAULT_SETTINGS } from '@shared/balance'
import {
  findMon,
  healthiestFirst,
  isAlive,
  isMaxLevel,
  monName,
  releaseBlocker,
  releaseValue,
  xpForNextLevel,
  xpForSession
} from '@shared/mons'
import { STARTER_SPECIES_ID, getSpecies } from '@shared/roster'
import type {
  AllowedApp,
  BreakKind,
  BreakState,
  MonRef,
  OwnedMon,
  SaveData,
  SessionOutcome,
  SessionRecord,
  SessionResult,
  SessionState,
  Settings,
  Stats
} from '@shared/types'
import { MAX_NICKNAME_LENGTH, isSameLocalDay } from '@shared/util'
import { GameError } from './errors'
import { createSession } from './session'

/*
 * Game rules that act on the save file. Functions here mutate the `save` draft they are
 * given (SaveStore.update hands them a copy and only commits it if they don't throw).
 */

export type UidFactory = () => string

export const MAX_ALLOWED_APPS = 50
/** Most Nuggetmon one release can let go of, so a single command stays a sane size. */
export const MAX_RELEASE_BATCH = 1000

export function newMon(speciesId: string, now: number, uid: string): OwnedMon {
  return {
    uid,
    speciesId,
    nickname: null,
    hp: BALANCE.maxHp,
    maxHp: BALANCE.maxHp,
    obtainedAt: now,
    sessionsCompleted: 0,
    level: 1,
    xp: 0,
    focusSeconds: 0,
    favorite: false,
    diedAt: null,
    fate: null
  }
}

export function emptyStats(): Stats {
  return {
    totalFocusSeconds: 0,
    sessionsCompleted: 0,
    sessionsFailed: 0,
    sessionsAbandoned: 0,
    pulls: 0,
    nuggetsEarned: 0,
    completedSinceLongBreak: 0,
    released: 0
  }
}

export function createInitialSave(now: number, makeUid: UidFactory): SaveData {
  const starter = newMon(STARTER_SPECIES_ID, now, makeUid())
  return {
    version: 1,
    createdAt: now,
    nuggets: BALANCE.startingNuggets,
    mons: [starter],
    partnerUid: starter.uid,
    discovered: [STARTER_SPECIES_ID],
    caught: { [STARTER_SPECIES_ID]: 1 },
    discoveredAt: { [STARTER_SPECIES_ID]: now },
    allowlist: [],
    settings: { ...DEFAULT_SETTINGS },
    stats: emptyStats(),
    history: [],
    activeSession: null
  }
}

export function monRef(mon: OwnedMon): MonRef {
  return { uid: mon.uid, name: monName(mon), speciesId: mon.speciesId }
}

/** Records a species in the Nuggetdex, dated `now`. Returns true if it was new. */
export function discover(save: SaveData, speciesId: string, now: number): boolean {
  if (save.discovered.includes(speciesId)) return false
  save.discovered.push(speciesId)
  save.discoveredAt[speciesId] = now
  return true
}

/**
 * Adds a Nuggetmon the player just got to the collection, the Nuggetdex and the catch counts.
 * Every new Nuggetmon comes through here so `caught` can't miss one. Returns true if its species
 * is new to the Nuggetdex.
 */
export function obtain(save: SaveData, mon: OwnedMon): boolean {
  save.mons.push(mon)
  save.caught[mon.speciesId] = (save.caught[mon.speciesId] ?? 0) + 1
  return discover(save, mon.speciesId, mon.obtainedAt)
}

export interface XpGain {
  /** XP actually added. Less than offered if the level cap was reached. */
  xp: number
  levelsGained: number
  /** HP restored by the level ups. */
  healed: number
}

/**
 * Adds XP to a Nuggetmon, levelling it up as many times as it has earned. Each level raises max
 * HP and, when `heal` is set and it is still alive, heals a share of the new max. At the level
 * cap XP stops accumulating (it stays at 0), so the bar reads full instead of filling forever.
 */
export function applyXp(mon: OwnedMon, amount: number, heal = true): XpGain {
  let remaining = Math.max(0, Math.floor(amount))
  const gain: XpGain = { xp: 0, levelsGained: 0, healed: 0 }
  while (remaining > 0 && !isMaxLevel(mon)) {
    const step = Math.min(remaining, xpForNextLevel(mon.level) - mon.xp)
    mon.xp += step
    remaining -= step
    gain.xp += step
    if (mon.xp < xpForNextLevel(mon.level)) break

    mon.level += 1
    mon.xp = 0
    mon.maxHp += BALANCE.hpPerLevel
    gain.levelsGained += 1
    if (heal && mon.hp > 0) {
      const healed = Math.min(Math.round(mon.maxHp * BALANCE.levelUpHealShare), mon.maxHp - mon.hp)
      mon.hp += healed
      gain.healed += healed
    }
  }
  if (isMaxLevel(mon)) mon.xp = 0
  return gain
}

/**
 * Makes sure there is a living partner. Falls back to the healthiest living Nuggetmon,
 * and if everyone has fallen a fresh Nugget wanders in so the player is never stuck.
 */
export function ensurePartner(
  save: SaveData,
  now: number,
  makeUid: UidFactory
): { partner: OwnedMon; changed: boolean; wanderedIn: boolean } {
  const current = findMon(save, save.partnerUid)
  if (current && isAlive(current)) return { partner: current, changed: false, wanderedIn: false }

  const living = save.mons.filter(isAlive).sort(healthiestFirst)
  if (living.length > 0) {
    save.partnerUid = living[0].uid
    return { partner: living[0], changed: true, wanderedIn: false }
  }

  const nugget = newMon(STARTER_SPECIES_ID, now, makeUid())
  obtain(save, nugget)
  save.partnerUid = nugget.uid
  return { partner: nugget, changed: true, wanderedIn: true }
}

/** Nuggets accumulated from on-task time. Only paid out if the session is completed. */
export function stakeFor(focusedSeconds: number): number {
  return Math.floor(focusedSeconds / BALANCE.secondsPerDrop) * BALANCE.nuggetsPerDrop
}

export function bonusFor(stake: number, warned: boolean): number {
  return warned ? 0 : Math.round(stake * BALANCE.perfectFocusBonus)
}

function requireInt(value: unknown, min: number, max: number, what: string): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
    throw new GameError(`${what} must be a whole number between ${min} and ${max}.`)
  }
  return value
}

export function beginSession(
  save: SaveData,
  minutes: unknown,
  now: number,
  id: string
): SessionState {
  const m = requireInt(minutes, BALANCE.minFocusMinutes, BALANCE.maxFocusMinutes, 'Focus time')
  if (save.activeSession) throw new GameError('A session is already running.')
  if (save.allowlist.length === 0) throw new GameError('Pick at least one productive app first.')
  const partner = findMon(save, save.partnerUid)
  if (!partner || !isAlive(partner)) throw new GameError('Choose a partner Nuggetmon first.')

  const session = createSession({
    id,
    now,
    plannedSeconds: m * 60,
    partnerUid: partner.uid,
    partnerHp: partner.hp
  })
  save.activeSession = session
  return session
}

/** Giving up in the first few seconds is a free cancel; after that it costs HP. */
export function giveUpOutcome(session: SessionState): 'cancelled' | 'gave-up' {
  return session.elapsedSeconds < BALANCE.freeCancelSeconds ? 'cancelled' : 'gave-up'
}

/**
 * Applies the end of a session to the save: payout, healing, XP and levels, penalties, death,
 * history. `culpritApp` is the app on screen when the session ended, remembered if the partner
 * died to it.
 */
export function finishSession(
  save: SaveData,
  session: SessionState,
  outcome: SessionOutcome,
  now: number,
  makeUid: UidFactory,
  culpritApp: string | null = null
): SessionResult {
  const mon = findMon(save, session.partnerUid)
  const completed = outcome === 'completed'
  const penalized =
    outcome === 'gave-up' ||
    (outcome === 'interrupted' && session.elapsedSeconds >= BALANCE.freeCancelSeconds)

  const stake = stakeFor(session.focusedSeconds)
  const bonus = completed ? bonusFor(stake, session.warned) : 0
  const nuggetsEarned = completed ? stake + bonus : 0

  let hpLost = session.hpLost
  let giveUpPenalty = 0
  let healed = 0
  let hpAfter = 0
  let died = false
  const levelBefore = mon?.level ?? 1
  let xpGained = 0
  let levelUpHealed = 0

  if (mon) {
    let hp = Math.min(mon.hp, session.partnerHp)
    if (penalized) {
      giveUpPenalty = Math.min(BALANCE.giveUpDamage, hp)
      hp -= giveUpPenalty
      hpLost += giveUpPenalty
    }
    mon.hp = hp
    if (completed && hp > 0) {
      healed = Math.min(BALANCE.healOnComplete, mon.maxHp - hp)
      mon.hp += healed
      mon.sessionsCompleted += 1
      // Levelling up comes after the completion heal, so its heal tops up from there.
      const gain = applyXp(mon, xpForSession(session.focusedSeconds))
      xpGained = gain.xp
      levelUpHealed = gain.healed
    }
    // Time together counts whether or not the session was finished, just like the stats do.
    if (outcome !== 'cancelled') mon.focusSeconds += session.focusedSeconds
    hpAfter = mon.hp
    if (hpAfter <= 0 && isAlive(mon)) {
      mon.diedAt = now
      mon.fate = { outcome, app: outcome === 'failed' ? culpritApp : null }
      died = true
    }
  }

  const stats = save.stats
  stats.totalFocusSeconds += session.focusedSeconds
  if (completed) {
    save.nuggets += nuggetsEarned
    stats.sessionsCompleted += 1
    stats.nuggetsEarned += nuggetsEarned
    stats.completedSinceLongBreak += 1
  } else if (outcome === 'failed') {
    stats.sessionsFailed += 1
  } else if (outcome !== 'cancelled') {
    stats.sessionsAbandoned += 1
  }

  if (outcome !== 'cancelled') {
    const record: SessionRecord = {
      id: session.id,
      startedAt: session.startedAt,
      endedAt: now,
      plannedSeconds: session.plannedSeconds,
      elapsedSeconds: session.elapsedSeconds,
      focusedSeconds: session.focusedSeconds,
      outcome,
      nuggetsEarned,
      partnerUid: session.partnerUid,
      speciesId: mon?.speciesId ?? STARTER_SPECIES_ID,
      hpLost
    }
    save.history.unshift(record)
    if (save.history.length > BALANCE.historyLimit) save.history.length = BALANCE.historyLimit
  }

  save.activeSession = null

  const partnerRef: MonRef = mon
    ? monRef(mon)
    : { uid: session.partnerUid, name: 'Your partner', speciesId: STARTER_SPECIES_ID }

  let newPartner: SessionResult['newPartner'] = null
  const replacement = ensurePartner(save, now, makeUid)
  if (replacement.changed) {
    newPartner = { ...monRef(replacement.partner), wanderedIn: replacement.wanderedIn }
  }

  return {
    sessionId: session.id,
    outcome,
    plannedSeconds: session.plannedSeconds,
    elapsedSeconds: session.elapsedSeconds,
    focusedSeconds: session.focusedSeconds,
    stake,
    bonus,
    warned: session.warned,
    nuggetsEarned,
    partner: partnerRef,
    hpLost,
    hpLostOffTask: session.hpLost,
    giveUpPenalty,
    healed,
    xpGained,
    levelBefore,
    levelAfter: mon?.level ?? levelBefore,
    levelUpHealed,
    hpAfter,
    maxHp: mon?.maxHp ?? BALANCE.maxHp,
    died,
    newPartner,
    suggestedBreak: completed ? suggestedBreak(save) : null
  }
}

export function suggestedBreak(save: SaveData): BreakKind {
  return save.stats.completedSinceLongBreak >= BALANCE.longBreakEvery ? 'long' : 'short'
}

export function beginBreak(save: SaveData, kind: BreakKind, now: number): BreakState {
  if (save.activeSession) throw new GameError("You can't take a break during a focus session.")
  if (kind !== 'short' && kind !== 'long') throw new GameError('Unknown break type.')
  const minutes = kind === 'long' ? save.settings.longBreakMinutes : save.settings.shortBreakMinutes
  if (kind === 'long') save.stats.completedSinceLongBreak = 0
  return { kind, startedAt: now, plannedSeconds: minutes * 60, elapsedSeconds: 0 }
}

export function setPartner(save: SaveData, uid: string): void {
  if (save.activeSession) throw new GameError("You can't switch partners during a session.")
  const mon = findMon(save, uid)
  if (!mon) throw new GameError('That Nuggetmon could not be found.')
  if (!isAlive(mon)) throw new GameError(`${monName(mon)} has passed on and can't be your partner.`)
  save.partnerUid = uid
}

/** Only the living can be made favourites, but a favourite that has fallen can be unmarked. */
export function setFavorite(save: SaveData, uid: string, favorite: boolean): void {
  const mon = findMon(save, uid)
  if (!mon) throw new GameError('That Nuggetmon could not be found.')
  if (favorite && !isAlive(mon)) {
    throw new GameError(`${monName(mon)} has passed on and can't be made a favourite.`)
  }
  mon.favorite = favorite
}

/**
 * Lets Nuggetmon go in exchange for a few nuggets each, by rarity. All or nothing: the whole
 * batch is checked before anything changes, so one bad pick can't half-release a selection.
 * The partner and favourites are protected, which is also what makes this safe mid-session.
 * Returns the nuggets gained.
 */
export function releaseMons(save: SaveData, uids: readonly string[]): number {
  if (uids.length === 0) throw new GameError('Pick at least one Nuggetmon to release.')
  if (uids.length > MAX_RELEASE_BATCH) {
    throw new GameError(`You can release up to ${MAX_RELEASE_BATCH} Nuggetmon at a time.`)
  }
  const picked = new Set<string>()
  let nuggets = 0
  for (const uid of uids) {
    const mon = findMon(save, uid)
    if (!mon) throw new GameError('That Nuggetmon could not be found.')
    if (picked.has(uid)) throw new GameError(`${monName(mon)} was picked more than once.`)
    const blocker = releaseBlocker(save, mon)
    if (blocker) throw new GameError(blocker)
    // Partners can't change mid-session, but never let go of the one a session is running with.
    if (uid === save.activeSession?.partnerUid) {
      throw new GameError(`${monName(mon)} is in the middle of a session with you.`)
    }
    picked.add(uid)
    nuggets += releaseValue(mon.speciesId)
  }

  save.mons = save.mons.filter((m) => !picked.has(m.uid))
  save.nuggets += nuggets
  save.stats.released += picked.size
  return nuggets
}

export function renameMon(save: SaveData, uid: string, nickname: string): void {
  const mon = findMon(save, uid)
  if (!mon) throw new GameError('That Nuggetmon could not be found.')
  const trimmed = nickname.trim().slice(0, MAX_NICKNAME_LENGTH)
  const speciesName = getSpecies(mon.speciesId)?.name
  mon.nickname = trimmed && trimmed !== speciesName ? trimmed : null
}

export function setAllowlist(save: SaveData, apps: AllowedApp[]): void {
  if (save.activeSession) {
    throw new GameError("You can't change your productive apps in the middle of a session.")
  }
  const byKey = new Map<string, AllowedApp>()
  for (const app of apps) byKey.set(app.key, app)
  if (byKey.size > MAX_ALLOWED_APPS)
    throw new GameError(`You can pick up to ${MAX_ALLOWED_APPS} apps.`)
  save.allowlist = [...byKey.values()]
}

export function updateSettings(save: SaveData, patch: Partial<Settings>): void {
  const next = { ...save.settings }
  if (patch.focusMinutes !== undefined) {
    next.focusMinutes = requireInt(
      patch.focusMinutes,
      BALANCE.minFocusMinutes,
      BALANCE.maxFocusMinutes,
      'Focus time'
    )
  }
  if (patch.shortBreakMinutes !== undefined) {
    next.shortBreakMinutes = requireInt(
      patch.shortBreakMinutes,
      BALANCE.minBreakMinutes,
      BALANCE.maxBreakMinutes,
      'Short break'
    )
  }
  if (patch.longBreakMinutes !== undefined) {
    next.longBreakMinutes = requireInt(
      patch.longBreakMinutes,
      BALANCE.minBreakMinutes,
      BALANCE.maxBreakMinutes,
      'Long break'
    )
  }
  save.settings = next
}

/**
 * Today's completed sessions and their focused time. Like the payout, only finished
 * sessions count: time from abandoned or failed sessions stays out of the daily total.
 */
export function todaySummary(
  history: readonly SessionRecord[],
  now: number
): { focusSeconds: number; completed: number } {
  let focusSeconds = 0
  let completed = 0
  for (const record of history) {
    if (record.outcome !== 'completed' || !isSameLocalDay(record.endedAt, now)) continue
    focusSeconds += record.focusedSeconds
    completed += 1
  }
  return { focusSeconds, completed }
}
