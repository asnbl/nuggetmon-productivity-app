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
