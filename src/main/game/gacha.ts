import { BALANCE } from '@shared/balance'
import { RARITY_ORDER, speciesOfRarity } from '@shared/roster'
import type { PullResult, Rarity, SaveData, Species } from '@shared/types'
import { GameError } from './errors'
import { discover, newMon } from './rules'

/** Returns a float in [0, 1). `Math.random` in production, seeded in tests. */
export type Rng = () => number

/** Small, fast, seedable PRNG for reproducible tests. */
export function mulberry32(seed: number): Rng {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function rollRarity(
  rng: Rng,
  weights: Record<Rarity, number> = BALANCE.rarityWeights
): Rarity {
  const total = RARITY_ORDER.reduce((sum, rarity) => sum + weights[rarity], 0)
  let roll = rng() * total
  for (const rarity of RARITY_ORDER) {
    roll -= weights[rarity]
    if (roll < 0) return rarity
  }
  return RARITY_ORDER[RARITY_ORDER.length - 1]
}

export function rollSpecies(rng: Rng, rarity: Rarity): Species {
  const pool = speciesOfRarity(rarity)
  return pool[Math.min(pool.length - 1, Math.floor(rng() * pool.length))]
}

/** Spends nuggets on one capsule and adds whatever comes out to the collection. */
export function pull(save: SaveData, rng: Rng, now: number, uid: string): PullResult {
  if (save.nuggets < BALANCE.pullCost) {
    throw new GameError(`You need ${BALANCE.pullCost - save.nuggets} more nuggets for a pull.`)
  }
  save.nuggets -= BALANCE.pullCost
  const species = rollSpecies(rng, rollRarity(rng))
  const mon = newMon(species.id, now, uid)
  save.mons.push(mon)
  const isNew = discover(save, species.id)
  save.stats.pulls += 1
  return { mon, isNew }
}

/** Opens several capsules in one go. All or nothing: it checks the price before pulling any. */
export function pullMany(
  save: SaveData,
  count: number,
  rng: Rng,
  now: number,
  makeUid: () => string
): PullResult[] {
  if (!Number.isInteger(count) || count < 1 || count > BALANCE.maxMultiPull) {
    throw new GameError(`You can open 1 to ${BALANCE.maxMultiPull} capsules at a time.`)
  }
  const price = count * BALANCE.pullCost
  if (save.nuggets < price) {
    throw new GameError(`You need ${price - save.nuggets} more nuggets for ${count} capsules.`)
  }
  return Array.from({ length: count }, () => pull(save, rng, now, makeUid()))
}
