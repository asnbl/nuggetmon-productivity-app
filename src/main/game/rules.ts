import { BALANCE, DEFAULT_SETTINGS } from '@shared/balance'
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

export function newMon(speciesId: string, now: number, uid: string): OwnedMon {
  return {
    uid,
    speciesId,
    nickname: null,
    hp: BALANCE.maxHp,
    maxHp: BALANCE.maxHp,
    obtainedAt: now,
    sessionsCompleted: 0,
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
    completedSinceLongBreak: 0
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
    allowlist: [],
    settings: { ...DEFAULT_SETTINGS },
    stats: emptyStats(),
    history: [],
    activeSession: null
  }
}

export function isAlive(mon: OwnedMon): boolean {
  return mon.diedAt === null
}

export function findMon(save: SaveData, uid: string | null): OwnedMon | undefined {
  return uid ? save.mons.find((m) => m.uid === uid) : undefined
}

export function displayName(mon: OwnedMon): string {
  return mon.nickname ?? getSpecies(mon.speciesId)?.name ?? 'Nuggetmon'
}

export function monRef(mon: OwnedMon): MonRef {
  return { uid: mon.uid, name: displayName(mon), speciesId: mon.speciesId }
}

/** Records a species in the Nuggetdex. Returns true if it was new. */
export function discover(save: SaveData, speciesId: string): boolean {
  if (save.discovered.includes(speciesId)) return false
  save.discovered.push(speciesId)
  return true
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

  const living = save.mons
    .filter(isAlive)
    .sort((a, b) => b.hp - a.hp || a.obtainedAt - b.obtainedAt)
  if (living.length > 0) {
    save.partnerUid = living[0].uid
    return { partner: living[0], changed: true, wanderedIn: false }
  }

  const nugget = newMon(STARTER_SPECIES_ID, now, makeUid())
  save.mons.push(nugget)
  discover(save, STARTER_SPECIES_ID)
  save.partnerUid = nugget.uid
  return { partner: nugget, changed: true, wanderedIn: true }
}

/** Nuggets accumulated from on-task time. Only paid out if the session is completed. */
export function stakeFor(focusedSeconds: number): number {
  return Math.floor(focusedSeconds / BALANCE.secondsPerNugget)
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
 * Applies the end of a session to the save: payout, healing, penalties, death, history.
 * `culpritApp` is the app on screen when the session ended, remembered if the partner died to it.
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

  if (mon) {
    let hp = Math.min(mon.hp, session.partnerHp)
    if (penalized) {
      giveUpPenalty = Math.min(BALANCE.giveUpDamage, hp)
      hp -= giveUpPenalty
      hpLost += giveUpPenalty
    }
    if (completed && hp > 0) {
      healed = Math.min(BALANCE.healOnComplete, mon.maxHp - hp)
      hp += healed
      mon.sessionsCompleted += 1
    }
    mon.hp = hp
    hpAfter = hp
    if (hp <= 0 && isAlive(mon)) {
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
  if (save.activeSession)
    throw new GameError("You can't switch partners in the middle of a session.")
  const mon = findMon(save, uid)
  if (!mon) throw new GameError('That Nuggetmon could not be found.')
  if (!isAlive(mon))
    throw new GameError(`${displayName(mon)} has passed on and can't be your partner.`)
  save.partnerUid = uid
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
