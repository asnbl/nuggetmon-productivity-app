import { BALANCE } from '@shared/balance'
import { getSpecies } from '@shared/roster'
import type { GameView, OwnedMon, Rarity } from '@shared/types'

export function monName(mon: OwnedMon): string {
  return mon.nickname ?? getSpecies(mon.speciesId)?.name ?? 'Nuggetmon'
}

export function speciesName(speciesId: string): string {
  return getSpecies(speciesId)?.name ?? 'Nuggetmon'
}

export function rarityOf(speciesId: string): Rarity {
  return getSpecies(speciesId)?.rarity ?? 'common'
}

export function findMon(view: GameView, uid: string | null): OwnedMon | undefined {
  return uid ? view.mons.find((m) => m.uid === uid) : undefined
}

export function partnerOf(view: GameView): OwnedMon | undefined {
  const mon = findMon(view, view.partnerUid)
  return mon && mon.diedAt === null ? mon : undefined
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
