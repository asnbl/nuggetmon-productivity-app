import { BALANCE } from '@shared/balance'
import { findMon, healthiestFirst, isAlive } from '@shared/mons'
import { getSpecies } from '@shared/roster'
import type { GameView, OwnedMon, Rarity } from '@shared/types'

export function speciesName(speciesId: string): string {
  return getSpecies(speciesId)?.name ?? 'Nuggetmon'
}

export function rarityOf(speciesId: string): Rarity {
  return getSpecies(speciesId)?.rarity ?? 'common'
}

/** Said the same way wherever the rule shows up, and the same as the main process says it. */
export const PARTNER_LOCKED = "You can't switch partners during a session."

export function partnerOf(view: GameView): OwnedMon | undefined {
  const mon = findMon(view, view.partnerUid)
  return mon && isAlive(mon) ? mon : undefined
}

/** The capsule colours in the machine art, softened so they sit quietly behind content. */
const ART_PASTELS = ['#9d9dc8', '#e9b3bc', '#98c4a9', '#a2cfcf', '#e9cf8f', '#e2b597']

/** A stable pastel for any key, so the same thing always gets the same colour. */
export function artPastel(key: string): string {
  let hash = 0
  for (const ch of key) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0
  return ART_PASTELS[hash % ART_PASTELS.length]
}

/** "Lv 4", or "Lv X" once a Nuggetmon reaches the level cap. */
export function levelLabel(level: number): string {
  return `Lv ${level >= BALANCE.maxLevel ? 'X' : level}`
}

export function cx(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(' ')
}

/** Giving up (after the free window) costs a flat amount of HP; at or below it, it's fatal. */
export function giveUpIsFatal(hp: number): boolean {
  return hp <= BALANCE.giveUpDamage
}

/** Seconds of continuous off-task time that would take a partner with `hp` to 0 HP. */
export function secondsOffTaskToFaint(hp: number): number {
  const hits = Math.max(1, Math.ceil(hp / BALANCE.damagePerHit))
  return BALANCE.suspicionHurtAt + (hits - 1) * BALANCE.secondsPerHit
}

/**
 * The healthiest living Nuggetmon other than `excludeUid` that could survive a give-up, in
 * the same order the game uses to pick a new partner after a death.
 */
export function healthiestSpare(view: GameView, excludeUid: string | null): OwnedMon | undefined {
  return view.mons
    .filter((m) => isAlive(m) && m.uid !== excludeUid && !giveUpIsFatal(m.hp))
    .sort(healthiestFirst)[0]
}

/** "Nov 8": enough to tell two of the same species apart. */
export function formatShortDay(time: number): string {
  return new Date(time).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

/** "Nov 8, 2026" */
export function formatDay(time: number): string {
  return new Date(time).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric'
  })
}

/** "Joined Nov 8 · 3 sessions" */
export function joinedLine(mon: OwnedMon): string {
  const n = mon.sessionsCompleted
  return `Joined ${formatShortDay(mon.obtainedAt)} · ${n} session${n === 1 ? '' : 's'}`
}

/** One line on how a Nuggetmon died. Deaths saved before fates were recorded get a plain line. */
export function epitaph(mon: OwnedMon): string {
  switch (mon.fate?.outcome) {
    case 'failed':
      return mon.fate.app ? `Lost to ${mon.fate.app}` : 'Lost while you were off task'
    case 'gave-up':
      return 'Lost when you gave up'
    case 'interrupted':
      return 'Lost when the app closed mid-session'
    default:
      return 'Ran out of HP'
  }
}
