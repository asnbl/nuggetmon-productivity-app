import { BALANCE } from './balance'
import { getSpecies } from './roster'
import type { OwnedMon } from './types'

/*
 * Rules about owned Nuggetmon that the main process and the UI both need, kept in one place so
 * a name or a partner choice can never differ between the two.
 */

/** Its nickname, or its species name if it has none. */
export function monName(mon: OwnedMon): string {
  return mon.nickname ?? getSpecies(mon.speciesId)?.name ?? 'Nuggetmon'
}

export function isAlive(mon: OwnedMon): boolean {
  return mon.diedAt === null
}

/** Looks a Nuggetmon up by uid in anything that holds the collection (the save or a view). */
export function findMon(
  owner: { readonly mons: readonly OwnedMon[] },
  uid: string | null
): OwnedMon | undefined {
  return uid ? owner.mons.find((m) => m.uid === uid) : undefined
}

/** Healthiest first, then longest-owned: the order a new partner is picked in. */
export function healthiestFirst(a: OwnedMon, b: OwnedMon): number {
  return b.hp - a.hp || a.obtainedAt - b.obtainedAt
}

/** XP needed to go from `level` to the next one. Grows with each level so later ones mean more. */
export function xpForNextLevel(level: number): number {
  return BALANCE.xpPerLevel * level
}

/**
 * XP a completed session earns: one per whole focused minute plus a flat bonus for finishing.
 * Sessions that end any other way earn none, and so does a session finished without a single
 * focused minute (sat out on the desktop or in Nuggetmon itself), so idling never levels up.
 */
export function xpForSession(focusedSeconds: number): number {
  const minutes = Math.floor(Math.max(0, focusedSeconds) / 60)
  return minutes > 0 ? minutes + BALANCE.xpCompletionBonus : 0
}

/** Max HP at a level: 100, +10 a level, and +10 more at Lv X (180 at Lv 9, 200 at Lv X). */
export function maxHpForLevel(level: number): number {
  const bonus = level >= BALANCE.maxLevel ? BALANCE.maxLevelHpBonus : 0
  return BALANCE.maxHp + BALANCE.hpPerLevel * (level - 1) + bonus
}

export function isMaxLevel(mon: Pick<OwnedMon, 'level'>): boolean {
  return mon.level >= BALANCE.maxLevel
}

/**
 * Where a Nuggetmon is within its current level, for an XP bar. At the cap there is no next
 * level, so the bar reads full.
 */
export function levelProgress(mon: Pick<OwnedMon, 'level' | 'xp'>): {
  xp: number
  needed: number
  ratio: number
  maxed: boolean
} {
  if (isMaxLevel(mon)) return { xp: 0, needed: 0, ratio: 1, maxed: true }
  const needed = xpForNextLevel(mon.level)
  return { xp: mon.xp, needed, ratio: Math.min(1, mon.xp / needed), maxed: false }
}

/** Nuggets you get back for releasing one of this species. */
export function releaseValue(speciesId: string): number {
  return BALANCE.releaseNuggets[getSpecies(speciesId)?.rarity ?? 'common']
}

/** Why this Nuggetmon can't be released right now, or null if it can. Same wording as the game. */
export function releaseBlocker(
  owner: { readonly partnerUid: string | null },
  mon: OwnedMon
): string | null {
  const name = monName(mon)
  if (!isAlive(mon)) return `${name} has passed on and rests in the Memorial.`
  if (mon.uid === owner.partnerUid) {
    return `${name} is your partner. Pick a different partner before releasing them.`
  }
  if (mon.favorite) return `${name} is a favourite. Unfavourite them first to release them.`
  return null
}

/** Nuggets a Nuggetmon's daily bonus is worth at this level. */
export function partnerBonusFor(level: number): number {
  return BALANCE.partnerBonusPerLevel * level
}

/** When its daily bonus is ready again: the local midnight after it was last paid (0 if never). */
export function bonusReadyAt(mon: Pick<OwnedMon, 'bonusClaimedAt'>): number {
  if (mon.bonusClaimedAt === null) return 0
  const next = new Date(mon.bonusClaimedAt)
  next.setHours(24, 0, 0, 0)
  return next.getTime()
}

export function isBonusReady(mon: Pick<OwnedMon, 'bonusClaimedAt'>, now: number): boolean {
  return now >= bonusReadyAt(mon)
}

/** Whether a session with this much focus is long enough to pay the daily bonus. */
export function earnsPartnerBonus(focusedSeconds: number): boolean {
  return focusedSeconds >= BALANCE.partnerBonusMinFocusMinutes * 60
}
