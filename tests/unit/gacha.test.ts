import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { BALANCE } from '@shared/balance'
import { RARITY_ORDER, ROSTER, speciesOfRarity } from '@shared/roster'
import type { Rarity } from '@shared/types'
import { GameError } from '../../src/main/game/errors'
import { mulberry32, pull, rollRarity, rollSpecies } from '../../src/main/game/gacha'
import { NOW, freshSave } from './helpers'

describe('roster', () => {
  it('has 64 unique Nuggetmon split 30/20/10/4 by rarity', () => {
    expect(ROSTER).toHaveLength(64)
    expect(new Set(ROSTER.map((s) => s.id)).size).toBe(64)
    const counts = Object.fromEntries(RARITY_ORDER.map((r) => [r, speciesOfRarity(r).length]))
    expect(counts).toEqual({ common: 30, rare: 20, epic: 10, legendary: 4 })
  })

  it('has an image on disk for every species', () => {
    const publicDir = path.resolve(__dirname, '../../src/renderer/public')
    const missing = ROSTER.filter((s) => !fs.existsSync(path.join(publicDir, s.image)))
    expect(missing.map((s) => s.image)).toEqual([])
  })
})

describe('pull', () => {
  it('costs nuggets and adds a new Nuggetmon to the collection', () => {
    const save = freshSave()
    const result = pull(save, mulberry32(1), NOW, 'pulled-1')
    expect(save.nuggets).toBe(BALANCE.startingNuggets - BALANCE.pullCost)
    expect(save.mons).toContainEqual(result.mon)
    expect(result.mon.hp).toBe(BALANCE.maxHp)
    expect(save.discovered).toContain(result.mon.speciesId)
    expect(save.stats.pulls).toBe(1)
  })

  it('refuses when you cannot afford it', () => {
    const save = freshSave({ nuggets: BALANCE.pullCost - 1 })
    expect(() => pull(save, Math.random, NOW, 'x')).toThrow(GameError)
    expect(() => pull(save, Math.random, NOW, 'x')).toThrow(/1 more nuggets/)
  })

  it('marks duplicates as not new but still adds them', () => {
    const save = freshSave({ nuggets: 10_000 })
    const rng = mulberry32(7)
    const seen = new Set(save.discovered)
    for (let i = 0; i < 100; i++) {
      const { mon, isNew } = pull(save, rng, NOW, `p${i}`)
      expect(isNew).toBe(!seen.has(mon.speciesId))
      seen.add(mon.speciesId)
    }
    expect(save.mons).toHaveLength(101)
  })
})

describe('odds', () => {
  it('matches the configured rarity weights', () => {
    const rng = mulberry32(12345)
    const n = 40_000
    const counts: Record<Rarity, number> = { common: 0, rare: 0, epic: 0, legendary: 0 }
    for (let i = 0; i < n; i++) counts[rollRarity(rng)]++
    const total = Object.values(BALANCE.rarityWeights).reduce((a, b) => a + b, 0)
    for (const rarity of RARITY_ORDER) {
      expect(counts[rarity] / n).toBeCloseTo(BALANCE.rarityWeights[rarity] / total, 1)
    }
  })

  it('always picks a species of the rolled rarity', () => {
    const rng = mulberry32(99)
    for (const rarity of RARITY_ORDER) {
      for (let i = 0; i < 50; i++) expect(rollSpecies(rng, rarity).rarity).toBe(rarity)
    }
    expect(rollSpecies(() => 0.999999999, 'legendary').rarity).toBe('legendary')
  })
})
