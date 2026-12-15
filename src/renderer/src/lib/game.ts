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
