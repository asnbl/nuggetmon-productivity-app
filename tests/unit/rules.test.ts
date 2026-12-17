import { describe, expect, it } from 'vitest'
import { BALANCE } from '@shared/balance'
import type { SessionState } from '@shared/types'
import { GameError } from '../../src/main/game/errors'
import {
  beginSession,
  createInitialSave,
  finishSession,
  giveUpOutcome,
  newMon,
  renameMon,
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
    expect(result.stake).toBe(100)
    expect(result.bonus).toBe(25)
    expect(result.warned).toBe(false)
    expect(result.nuggetsEarned).toBe(125)
    expect(save.nuggets).toBe(BALANCE.startingNuggets + 125)
    expect(result.healed).toBe(BALANCE.healOnComplete)
    expect(save.mons[0].hp).toBe(70)
    expect(save.mons[0].sessionsCompleted).toBe(1)
    expect(save.stats.sessionsCompleted).toBe(1)
    expect(save.history[0].outcome).toBe('completed')
    expect(save.activeSession).toBeNull()
    expect(result.suggestedBreak).toBe('short')
  })

  it('drops the bonus if the partner ever had to warn you', () => {
    const save = freshSave()
    const session = sessionWith({ elapsedSeconds: 1500, focusedSeconds: 1200, warned: true }, save)
    const result = finishSession(save, session, 'completed', NOW, uidFactory())
    expect(result.nuggetsEarned).toBe(80)
    expect(result.bonus).toBe(0)
    // The result says why, so the payout screen can too.
    expect(result.warned).toBe(true)
  })

  it('suggests a long break every few completed sessions', () => {
    const save = freshSave()
    save.stats.completedSinceLongBreak = BALANCE.longBreakEvery - 1
    const session = sessionWith({ elapsedSeconds: 1500, focusedSeconds: 1500 }, save)
    expect(finishSession(save, session, 'completed', NOW, uidFactory()).suggestedBreak).toBe('long')
  })

  it('pays nothing and costs HP when you give up after the free window', () => {
    const save = freshSave()
    const session = sessionWith({ elapsedSeconds: 600, focusedSeconds: 600 }, save)
    expect(giveUpOutcome(session)).toBe('gave-up')
    const result = finishSession(save, session, 'gave-up', NOW, uidFactory())
    expect(result.nuggetsEarned).toBe(0)
    expect(result.stake).toBe(40)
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
    expect(() => setPartner(save, 'elmo')).toThrow(/middle of a session/)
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
    updateSettings(save, { focusMinutes: 50, shortBreakMinutes: 10 })
    expect(save.settings).toMatchObject({ focusMinutes: 50, shortBreakMinutes: 10 })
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
