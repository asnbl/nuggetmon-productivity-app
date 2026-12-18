import { describe, expect, it } from 'vitest'
import { BALANCE } from '@shared/balance'
import {
  bonusReadyAt,
  isBonusReady,
  levelProgress,
  maxHpForLevel,
  releaseBlocker,
  releaseValue,
  xpForNextLevel,
  xpForSession
} from '@shared/mons'
import type { SaveData, SessionOutcome, SessionResult, SessionState } from '@shared/types'
import { GameError } from '../../src/main/game/errors'
import {
  MAX_RELEASE_BATCH,
  applyXp,
  beginSession,
  createInitialSave,
  ensurePartner,
  finishSession,
  giveUpOutcome,
  newMon,
  obtain,
  releaseMons,
  renameMon,
  setFavorite,
  setPartner,
  todaySummary,
  updateSettings
} from '../../src/main/game/rules'
import { NOW, freshSave, uidFactory } from './helpers'

function sessionWith(overrides: Partial<SessionState>, save = freshSave()): SessionState {
  const s = beginSession(save, 25, NOW, 'session-1')
  return { ...s, ...overrides }
}

describe('new player', () => {
  it('starts with a Nugget partner and enough nuggets for one pull', () => {
    const save = createInitialSave(NOW, uidFactory())
    expect(save.mons).toHaveLength(1)
    expect(save.mons[0].speciesId).toBe('nugget')
    expect(save.partnerUid).toBe(save.mons[0].uid)
    expect(save.nuggets).toBe(BALANCE.pullCost)
    expect(save.discovered).toEqual(['nugget'])
    expect(save.caught).toEqual({ nugget: 1 })
    expect(save.discoveredAt).toEqual({ nugget: NOW })
    expect(save.mons[0]).toMatchObject({ level: 1, xp: 0, focusSeconds: 0, favorite: false })
    expect(save.stats.released).toBe(0)
  })
})

describe('beginSession', () => {
  it('needs at least one productive app', () => {
    expect(() => beginSession(freshSave({ allowlist: [] }), 25, NOW, 's')).toThrow(GameError)
  })

  it('validates the duration', () => {
    expect(() => beginSession(freshSave(), 0, NOW, 's')).toThrow(/between/)
    expect(() => beginSession(freshSave(), 2.5, NOW, 's')).toThrow(/between/)
    expect(() => beginSession(freshSave(), '25', NOW, 's')).toThrow(/between/)
  })

  it('needs a living partner', () => {
    const save = freshSave()
    save.mons[0].diedAt = NOW
    expect(() => beginSession(save, 25, NOW, 's')).toThrow(/partner/)
  })

  it('records the active session for crash recovery', () => {
    const save = freshSave()
    const session = beginSession(save, 25, NOW, 's')
    expect(save.activeSession).toEqual(session)
    expect(session.plannedSeconds).toBe(1500)
  })
})

describe('finishSession', () => {
  it('pays the stake plus the perfect-focus bonus and heals on completion', () => {
    const save = freshSave()
    save.mons[0].hp = 50
    const session = sessionWith({ elapsedSeconds: 1500, focusedSeconds: 1500, partnerHp: 50 }, save)
    const result = finishSession(save, session, 'completed', NOW, uidFactory())
    expect(result.stake).toBe(500)
    expect(result.bonus).toBe(125)
    expect(result.warned).toBe(false)
    // 500 + 125, plus the Lv 1 partner's daily bonus.
    expect(result.partnerBonus).toBe(100)
    expect(result.nuggetsEarned).toBe(725)
    expect(save.nuggets).toBe(BALANCE.startingNuggets + 725)
    expect(result.healed).toBe(BALANCE.healOnComplete)
    // Its first full session is also enough for a level up, which heals a little more.
    expect(save.mons[0].hp).toBe(50 + BALANCE.healOnComplete + result.levelUpHealed)
    expect(save.mons[0].sessionsCompleted).toBe(1)
    expect(save.stats.sessionsCompleted).toBe(1)
    expect(save.history[0].outcome).toBe('completed')
    expect(save.activeSession).toBeNull()
  })

  it('drops the bonus if the partner ever had to warn you', () => {
    const save = freshSave()
    const session = sessionWith({ elapsedSeconds: 1500, focusedSeconds: 1200, warned: true }, save)
    const result = finishSession(save, session, 'completed', NOW, uidFactory())
    expect(result.nuggetsEarned).toBe(400 + result.partnerBonus)
    expect(result.bonus).toBe(0)
    // The result says why, so the payout screen can too.
    expect(result.warned).toBe(true)
  })

  it('pays nothing and costs HP when you give up after the free window', () => {
    const save = freshSave()
    const session = sessionWith({ elapsedSeconds: 600, focusedSeconds: 600 }, save)
    expect(giveUpOutcome(session)).toBe('gave-up')
    const result = finishSession(save, session, 'gave-up', NOW, uidFactory())
    expect(result.nuggetsEarned).toBe(0)
    expect(result.stake).toBe(200)
    expect(save.nuggets).toBe(BALANCE.startingNuggets)
    expect(save.mons[0].hp).toBe(100 - BALANCE.giveUpDamage)
    expect(save.stats.sessionsAbandoned).toBe(1)
  })

  it('itemizes off-task damage separately from the give-up penalty', () => {
    const save = freshSave()
    const session = sessionWith({ elapsedSeconds: 600, partnerHp: 85, hpLost: 15 }, save)
    const result = finishSession(save, session, 'gave-up', NOW, uidFactory())
    expect(result.hpLostOffTask).toBe(15)
    expect(result.giveUpPenalty).toBe(BALANCE.giveUpDamage)
    expect(result.hpLost).toBe(15 + BALANCE.giveUpDamage)
    expect(result.hpAfter).toBe(85 - BALANCE.giveUpDamage)
    expect(result.maxHp).toBe(BALANCE.maxHp)
  })

  it('lets you cancel for free right after starting', () => {
    const save = freshSave()
    const session = sessionWith({ elapsedSeconds: 5 }, save)
    expect(giveUpOutcome(session)).toBe('cancelled')
    finishSession(save, session, 'cancelled', NOW, uidFactory())
    expect(save.mons[0].hp).toBe(100)
    expect(save.history).toHaveLength(0)
    expect(save.stats.sessionsAbandoned).toBe(0)
  })

  it('treats an interrupted session like giving up (after the free window)', () => {
    const save = freshSave()
    const session = sessionWith({ elapsedSeconds: 300 }, save)
    finishSession(save, session, 'interrupted', NOW, uidFactory())
    expect(save.mons[0].hp).toBe(100 - BALANCE.giveUpDamage)
  })

  it('records a death and hands the partner role to the healthiest survivor', () => {
    const save = freshSave()
    const weak = newMon('kirby', NOW, 'kirby-1')
    weak.hp = 30
    const strong = newMon('elmo', NOW, 'elmo-1')
    strong.hp = 80
    save.mons.push(weak, strong)
    const session = sessionWith({ partnerHp: 0, hpLost: 100, elapsedSeconds: 400 }, save)
    const result = finishSession(save, session, 'failed', NOW + 1, uidFactory(), 'Steam')
    expect(result.died).toBe(true)
    expect(save.mons[0].diedAt).toBe(NOW + 1)
    expect(save.mons[0].fate).toEqual({ outcome: 'failed', app: 'Steam' })
    expect(save.partnerUid).toBe('elmo-1')
    expect(result.newPartner).toMatchObject({ uid: 'elmo-1', wanderedIn: false })
    expect(save.stats.sessionsFailed).toBe(1)
  })

  it('sends in a fresh Nugget if nobody is left', () => {
    const save = freshSave()
    const session = sessionWith({ partnerHp: 0, elapsedSeconds: 400 }, save)
    const result = finishSession(save, session, 'failed', NOW, uidFactory('new'))
    expect(result.newPartner).toMatchObject({ uid: 'new-1', speciesId: 'nugget', wanderedIn: true })
    expect(save.mons.filter((m) => m.diedAt === null)).toHaveLength(1)
    // The starter and the Nugget that wandered in both count as caught.
    expect(save.caught.nugget).toBe(2)
  })

  it('can kill a weakened partner when you give up', () => {
    const save = freshSave()
    save.mons[0].hp = 10
    const session = sessionWith({ partnerHp: 10, elapsedSeconds: 600 }, save)
    const result = finishSession(save, session, 'gave-up', NOW, uidFactory())
    expect(result.died).toBe(true)
    expect(result.hpAfter).toBe(0)
    // The penalty can only take what was left.
    expect(result.giveUpPenalty).toBe(10)
    // Giving up is what killed it, whatever was on screen.
    expect(save.mons[0].fate).toEqual({ outcome: 'gave-up', app: null })
  })
})

describe('collection management', () => {
  it("won't partner with a fallen Nuggetmon or switch mid-session", () => {
    const save = freshSave()
    const ghost = newMon('kirby', NOW, 'ghost')
    ghost.hp = 0
    ghost.diedAt = NOW
    save.mons.push(ghost, newMon('elmo', NOW, 'elmo'))
    expect(() => setPartner(save, 'ghost')).toThrow(GameError)
    beginSession(save, 25, NOW, 's')
    expect(() => setPartner(save, 'elmo')).toThrow(/switch partners during a session/)
  })

  it('trims nicknames and clears them when blank', () => {
    const save = freshSave()
    const uid = save.mons[0].uid
    renameMon(save, uid, '   Sir Nugget the Third, Destroyer of Procrastination   ')
    expect(save.mons[0].nickname).toBe('Sir Nugget the Third, De')
    renameMon(save, uid, '   ')
    expect(save.mons[0].nickname).toBeNull()
    renameMon(save, uid, 'Nugget')
    expect(save.mons[0].nickname).toBeNull()
  })

  it('validates settings', () => {
    const save = freshSave()
    updateSettings(save, { focusMinutes: 50 })
    expect(save.settings).toMatchObject({ focusMinutes: 50 })
    expect(() => updateSettings(save, { focusMinutes: 9999 })).toThrow(GameError)
  })
})

describe('todaySummary', () => {
  it('only counts sessions that ended today', () => {
    const save = freshSave()
    const done = sessionWith({ elapsedSeconds: 1500, focusedSeconds: 1500 }, save)
    finishSession(save, done, 'completed', NOW, uidFactory())
    save.history.push({ ...save.history[0], id: 'old', endedAt: NOW - 3 * 86_400_000 })
    expect(todaySummary(save.history, NOW)).toEqual({ focusSeconds: 1500, completed: 1 })
  })

  it("leaves out focus time from sessions that weren't finished", () => {
    const save = freshSave()
    const done = sessionWith({ elapsedSeconds: 1500, focusedSeconds: 1500 }, save)
    finishSession(save, done, 'completed', NOW, uidFactory())
    const quit = sessionWith({ id: 'quit', elapsedSeconds: 600, focusedSeconds: 600 }, save)
    finishSession(save, quit, 'gave-up', NOW, uidFactory())
    expect(todaySummary(save.history, NOW)).toEqual({ focusSeconds: 1500, completed: 1 })
  })
})

describe('levels', () => {
  const completed = (
    save: SaveData,
    focusedSeconds: number,
    partnerHp = save.mons[0].hp
  ): SessionResult =>
    finishSession(
      save,
      sessionWith({ elapsedSeconds: focusedSeconds, focusedSeconds, partnerHp }, save),
      'completed',
      NOW,
      uidFactory()
    )

  it('needs more XP for each level', () => {
    expect(xpForNextLevel(1)).toBe(BALANCE.xpPerLevel)
    expect(xpForNextLevel(2)).toBe(BALANCE.xpPerLevel * 2)
    expect(xpForNextLevel(10)).toBe(BALANCE.xpPerLevel * 10)
  })

  it('earns one XP per whole focused minute plus a bonus for finishing', () => {
    // Without a single focused minute there's nothing to reward, finished or not.
    expect(xpForSession(0)).toBe(0)
    expect(xpForSession(59)).toBe(0)
    expect(xpForSession(119)).toBe(1 + BALANCE.xpCompletionBonus)
    expect(xpForSession(1500)).toBe(25 + BALANCE.xpCompletionBonus)
  })

  it('levels up after a completed session, growing max HP and healing a share of it', () => {
    const save = freshSave()
    save.mons[0].hp = 40
    const result = completed(save, 1500)
    const mon = save.mons[0]
    // 35 XP: 30 to reach level 2, with 5 carried into it.
    expect(result.xpGained).toBe(35)
    expect(mon).toMatchObject({ level: 2, xp: 5, maxHp: BALANCE.maxHp + BALANCE.hpPerLevel })
    expect(result).toMatchObject({ levelBefore: 1, levelAfter: 2, maxHp: 110 })
    // The completion heal first, then 25% of the new 110 max HP (27.5, rounded).
    expect(result.healed).toBe(BALANCE.healOnComplete)
    expect(result.levelUpHealed).toBe(28)
    expect(mon.hp).toBe(40 + 20 + 28)
    expect(result.hpAfter).toBe(mon.hp)
  })

  it('can gain several levels in one long session', () => {
    const save = freshSave()
    save.mons[0].hp = 10
    // 180 min + 10 = 190 XP: 30 + 60 + 90 reach level 4, with 10 left over.
    const result = completed(save, 180 * 60)
    const mon = save.mons[0]
    expect(result).toMatchObject({ xpGained: 190, levelBefore: 1, levelAfter: 4, maxHp: 130 })
    expect(mon).toMatchObject({ level: 4, xp: 10, maxHp: 130 })
    // A heal per level, each a quarter of the max HP at that level: 28 + 30 + 33.
    expect(result.levelUpHealed).toBe(28 + 30 + 33)
    expect(mon.hp).toBe(10 + 20 + 91)
  })

  it('never heals past the new max HP', () => {
    const save = freshSave()
    const result = completed(save, 1500)
    expect(result.healed).toBe(0)
    expect(result.levelUpHealed).toBe(BALANCE.hpPerLevel)
    expect(save.mons[0].hp).toBe(save.mons[0].maxHp)
  })

  it('stops at the level cap and discards the rest', () => {
    const save = freshSave()
    const mon = save.mons[0]
    mon.level = BALANCE.maxLevel - 1
    mon.xp = xpForNextLevel(mon.level) - 10
    const first = completed(save, 1500)
    expect(first).toMatchObject({ xpGained: 10, levelAfter: BALANCE.maxLevel })
    expect(mon).toMatchObject({ level: BALANCE.maxLevel, xp: 0 })
    const second = completed(save, 1500)
    expect(second).toMatchObject({
      xpGained: 0,
      levelBefore: BALANCE.maxLevel,
      levelAfter: BALANCE.maxLevel
    })
    expect(mon.xp).toBe(0)
    expect(levelProgress(mon)).toEqual({ xp: 0, needed: 0, ratio: 1, maxed: true })
  })

  it('can add XP without healing (for bookkeeping)', () => {
    const mon = newMon('kirby', NOW, 'k')
    mon.hp = 50
    expect(applyXp(mon, 100, false)).toEqual({ xp: 100, levelsGained: 2, healed: 0 })
    expect(mon).toMatchObject({ level: 3, xp: 10, maxHp: 120, hp: 50 })
  })

  it('shows progress through the current level', () => {
    expect(levelProgress({ level: 1, xp: 15 })).toEqual({
      xp: 15,
      needed: 30,
      ratio: 0.5,
      maxed: false
    })
  })

  it.each<SessionOutcome>(['failed', 'gave-up', 'cancelled', 'interrupted'])(
    'earns no XP when the session is %s',
    (outcome) => {
      const save = freshSave()
      const mon = save.mons[0]
      const partnerHp = outcome === 'failed' ? 0 : mon.hp
      const elapsed = outcome === 'cancelled' ? 5 : 1500
      const session = sessionWith(
        { elapsedSeconds: elapsed, focusedSeconds: elapsed, partnerHp },
        save
      )
      const result = finishSession(save, session, outcome, NOW, uidFactory())
      expect(result).toMatchObject({ xpGained: 0, levelBefore: 1, levelAfter: 1, levelUpHealed: 0 })
      expect(mon).toMatchObject({ level: 1, xp: 0, maxHp: BALANCE.maxHp })
    }
  )

  it('adds up time spent together in every session that was not cancelled', () => {
    const save = freshSave()
    const uid = save.mons[0].uid
    const run = (id: string, outcome: SessionOutcome, focusedSeconds: number): void => {
      const session = sessionWith({ id, elapsedSeconds: focusedSeconds, focusedSeconds }, save)
      finishSession(save, session, outcome, NOW, uidFactory())
    }
    run('a', 'completed', 1500)
    run('b', 'gave-up', 600)
    run('c', 'cancelled', 20)
    expect(save.mons.find((m) => m.uid === uid)?.focusSeconds).toBe(2100)
  })
})

describe('favourites', () => {
  it('marks and unmarks a favourite', () => {
    const save = freshSave()
    const uid = save.mons[0].uid
    setFavorite(save, uid, true)
    expect(save.mons[0].favorite).toBe(true)
    setFavorite(save, uid, false)
    expect(save.mons[0].favorite).toBe(false)
  })

  it('only lets the living become favourites, but a fallen favourite can be unmarked', () => {
    const save = freshSave()
    const ghost = newMon('kirby', NOW, 'ghost')
    ghost.diedAt = NOW
    ghost.hp = 0
    save.mons.push(ghost)
    expect(() => setFavorite(save, 'ghost', true)).toThrow(/passed on/)
    ghost.favorite = true
    setFavorite(save, 'ghost', false)
    expect(ghost.favorite).toBe(false)
    expect(() => setFavorite(save, 'nobody', true)).toThrow(/could not be found/)
  })
})

describe('releasing', () => {
  function teamSave(): SaveData {
    const save = freshSave()
    const ghost = newMon('chao', NOW, 'ghost')
    ghost.diedAt = NOW
    ghost.hp = 0
    const fave = newMon('totoro', NOW, 'fave')
    fave.favorite = true
    for (const mon of [
      newMon('kirby', NOW, 'kirby'),
      newMon('elmo', NOW, 'elmo'),
      newMon('goku', NOW, 'goku'),
      newMon('oshawott', NOW, 'oshawott'),
      ghost,
      fave
    ]) {
      obtain(save, mon)
    }
    return save
  }

  it('is worth more nuggets the rarer the Nuggetmon', () => {
    expect(releaseValue('elmo')).toBe(BALANCE.releaseNuggets.common)
    expect(releaseValue('oshawott')).toBe(BALANCE.releaseNuggets.rare)
    expect(releaseValue('kirby')).toBe(BALANCE.releaseNuggets.epic)
    expect(releaseValue('goku')).toBe(BALANCE.releaseNuggets.legendary)
  })

  it('lets several go at once for nuggets and counts them', () => {
    const save = teamSave()
    const caught = { ...save.caught }
    const gained = releaseMons(save, ['kirby', 'elmo', 'goku', 'oshawott'])
    expect(gained).toBe(50 + 10 + 100 + 25)
    expect(save.nuggets).toBe(BALANCE.startingNuggets + gained)
    expect(save.mons.map((m) => m.uid)).toEqual([save.partnerUid, 'ghost', 'fave'])
    expect(save.stats.released).toBe(4)
    // What you once caught stays in the Nuggetdex.
    expect(save.caught).toEqual(caught)
    expect(save.discovered).toContain('goku')
  })

  it.each([
    ['nothing', [], /at least one/],
    ['the partner', ['kirby', 'mon-1'], /is your partner/],
    ['a favourite', ['kirby', 'fave'], /is a favourite/],
    ['the fallen', ['kirby', 'ghost'], /passed on/],
    ['an unknown Nuggetmon', ['kirby', 'nobody'], /could not be found/],
    ['the same one twice', ['kirby', 'elmo', 'kirby'], /Kirby was picked more than once/]
  ])('refuses to release %s, and lets none go', (_what, uids, message) => {
    const save = teamSave()
    const before = structuredClone(save)
    expect(() => releaseMons(save, uids)).toThrow(GameError)
    expect(() => releaseMons(save, uids)).toThrow(message)
    expect(save).toEqual(before)
  })

  it('names the Nuggetmon that blocks a release', () => {
    const save = teamSave()
    const fave = save.mons.find((m) => m.uid === 'fave')!
    expect(releaseBlocker(save, fave)).toMatch(/^Totoro is a favourite/)
    fave.nickname = 'Big Guy'
    expect(() => releaseMons(save, ['fave'])).toThrow(/^Big Guy is a favourite/)
    expect(
      releaseBlocker(
        save,
        save.mons.find((m) => m.uid === 'kirby')!
      )
    ).toBeNull()
  })

  it('works during a session, since the partner is protected', () => {
    const save = teamSave()
    beginSession(save, 25, NOW, 's')
    expect(releaseMons(save, ['elmo'])).toBe(BALANCE.releaseNuggets.common)
    expect(() => releaseMons(save, [save.partnerUid!])).toThrow(/partner/)
  })

  it('caps how many can go in one batch', () => {
    const save = teamSave()
    const uids = Array.from({ length: MAX_RELEASE_BATCH + 1 }, (_, i) => `x${i}`)
    expect(() => releaseMons(save, uids)).toThrow(/up to/)
  })
})

describe('catch counts', () => {
  it('counts a Nugget that wanders in when everyone has fallen', () => {
    const save = freshSave()
    save.mons[0].diedAt = NOW
    save.mons[0].hp = 0
    const { wanderedIn } = ensurePartner(save, NOW, uidFactory('w'))
    expect(wanderedIn).toBe(true)
    expect(save.caught).toEqual({ nugget: 2 })
  })
})

describe('Nuggetdex dates', () => {
  it('dates a species the first time it is obtained and never moves the date', () => {
    const save = freshSave()
    expect(obtain(save, newMon('kirby', NOW + 1000, 'k1'))).toBe(true)
    expect(obtain(save, newMon('kirby', NOW + 5000, 'k2'))).toBe(false)
    expect(save.discoveredAt).toEqual({ nugget: NOW, kirby: NOW + 1000 })
  })

  it('keeps the first date when a Nugget wanders in later', () => {
    const save = freshSave()
    save.mons[0].diedAt = NOW
    save.mons[0].hp = 0
    ensurePartner(save, NOW + 60_000, uidFactory('w'))
    expect(save.discoveredAt).toEqual({ nugget: NOW })
  })
})

describe('partner bonus', () => {
  const HOUR = 3600_000
  const finish = (save: SaveData, now: number, focusedSeconds = 1500): SessionResult => {
    const s = beginSession(save, 25, now, `s-${now}`)
    return finishSession(
      save,
      { ...s, focusedSeconds, elapsedSeconds: 1500 },
      'completed',
      now,
      uidFactory()
    )
  }

  it('pays 100 × level once a day, at the level the session started at', () => {
    const save = freshSave()
    save.mons[0].level = 4
    save.mons[0].xp = xpForNextLevel(4) - 1
    const r = finish(save, NOW)
    expect(r.levelAfter).toBe(5)
    expect(r.partnerBonus).toBe(400)
    expect(r.partnerBonusMissed).toBeNull()
    expect(r.nuggetsEarned).toBe(r.stake + r.bonus + 400)
    expect(save.mons[0].bonusClaimedAt).toBe(NOW)

    const again = finish(save, NOW + HOUR)
    expect(again.partnerBonus).toBe(0)
    expect(again.partnerBonusMissed).toBe('cooldown')
  })

  it('recharges at local midnight', () => {
    const save = freshSave()
    finish(save, NOW)
    const midnight = new Date(NOW)
    midnight.setHours(24, 0, 0, 0)
    expect(bonusReadyAt(save.mons[0])).toBe(midnight.getTime())
    expect(isBonusReady(save.mons[0], midnight.getTime() - 1)).toBe(false)
    const level = save.mons[0].level
    expect(finish(save, midnight.getTime()).partnerBonus).toBe(100 * level)
  })

  it('needs enough focus, and is never paid for an unfinished session', () => {
    const save = freshSave()
    const short = finish(save, NOW, BALANCE.partnerBonusMinFocusMinutes * 60 - 1)
    expect(short.partnerBonusMissed).toBe('too-short')
    expect(save.mons[0].bonusClaimedAt).toBeNull()

    const s = beginSession(save, 25, NOW, 'quit')
    const r = finishSession(
      save,
      { ...s, focusedSeconds: 1500, elapsedSeconds: 1500 },
      'gave-up',
      NOW,
      uidFactory()
    )
    expect(r.partnerBonus).toBe(0)
    expect(r.partnerBonusMissed).toBeNull()
    expect(save.mons[0].bonusClaimedAt).toBeNull()
  })
})

describe('Lv X max HP', () => {
  it('jumps from 180 at Lv 9 to 200 at Lv X', () => {
    const mon = newMon('nugget', NOW, 'm')
    applyXp(mon, 100_000)
    expect(mon.level).toBe(BALANCE.maxLevel)
    expect(mon.maxHp).toBe(200)
    expect(maxHpForLevel(9)).toBe(180)
    expect(maxHpForLevel(BALANCE.maxLevel)).toBe(200)
  })
})
