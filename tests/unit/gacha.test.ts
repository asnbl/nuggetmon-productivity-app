import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { BALANCE } from '@shared/balance'
import { RARITY_ORDER, ROSTER, speciesOfRarity } from '@shared/roster'
import type { Rarity } from '@shared/types'
import { GameError } from '../../src/main/game/errors'
import { mulberry32, pull, pullMany, rollRarity, rollSpecies } from '../../src/main/game/gacha'
import { NOW, freshSave, uidFactory } from './helpers'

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
    expect(save.discoveredAt[result.mon.speciesId]).toBe(NOW)
    expect(save.stats.pulls).toBe(1)
    expect(result.mon).toMatchObject({ level: 1, xp: 0, focusSeconds: 0, favorite: false })
  })

  it('counts every catch of a species, duplicates included', () => {
    const save = freshSave({ nuggets: 10_000 })
    const rng = mulberry32(7)
    const pulled = Array.from({ length: 30 }, (_, i) => pull(save, rng, NOW, `p${i}`).mon)
    const expected: Record<string, number> = { nugget: 1 }
    for (const mon of pulled) expected[mon.speciesId] = (expected[mon.speciesId] ?? 0) + 1
    expect(save.caught).toEqual(expected)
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

  it('dates each species by the pull that first found it', () => {
    const save = freshSave({ nuggets: 10_000 })
    const rng = mulberry32(7)
    const first: Record<string, number> = { nugget: NOW }
    for (let i = 1; i <= 40; i++) {
      const { mon } = pull(save, rng, NOW + i, `p${i}`)
      first[mon.speciesId] ??= NOW + i
    }
    expect(save.discoveredAt).toEqual(first)
  })
})

describe('pullMany', () => {
  it('opens several capsules and charges for all of them', () => {
    const save = freshSave({ nuggets: BALANCE.pullCost * 4 + 30 })
    const results = pullMany(save, 4, mulberry32(3), NOW, uidFactory('multi'))
    expect(results.map((r) => r.mon.uid)).toEqual(['multi-1', 'multi-2', 'multi-3', 'multi-4'])
    expect(save.nuggets).toBe(30)
    expect(save.stats.pulls).toBe(4)
    expect(save.mons).toHaveLength(5)
  })

  it('only calls the first copy of a species new', () => {
    const save = freshSave({ nuggets: BALANCE.pullCost * 10 })
    // A fixed roll lands on the same species every time.
    const results = pullMany(save, 3, () => 0.5, NOW, uidFactory())
    expect(new Set(results.map((r) => r.mon.speciesId)).size).toBe(1)
    expect(results.map((r) => r.isNew)).toEqual([true, false, false])
    expect(save.caught[results[0].mon.speciesId]).toBe(3)
  })

  it('pulls nothing unless it can pay for every capsule', () => {
    const save = freshSave({ nuggets: BALANCE.pullCost * 3 - 1 })
    expect(() => pullMany(save, 3, Math.random, NOW, uidFactory())).toThrow(/1 more nuggets/)
    expect(save.nuggets).toBe(BALANCE.pullCost * 3 - 1)
    expect(save.mons).toHaveLength(1)
    expect(save.caught).toEqual({ nugget: 1 })
  })

  it('rejects counts outside 1 to the multi-pull limit', () => {
    const save = freshSave({ nuggets: 100_000 })
    for (const count of [0, -1, 2.5, BALANCE.maxMultiPull + 1, Number.NaN]) {
      expect(() => pullMany(save, count, Math.random, NOW, uidFactory())).toThrow(GameError)
    }
    expect(save.stats.pulls).toBe(0)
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
