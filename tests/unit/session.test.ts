import { describe, expect, it } from 'vitest'
import { BALANCE } from '@shared/balance'
import type { Activity, SessionState } from '@shared/types'
import { advance, createSession, type SessionEvent } from '../../src/main/game/session'
import { NOW } from './helpers'

function start(plannedSeconds = 25 * 60, partnerHp = 100): SessionState {
  return createSession({ id: 's1', now: NOW, plannedSeconds, partnerUid: 'mon-1', partnerHp })
}

/** Runs `seconds` one-second ticks of the same activity and collects every event. */
function run(
  state: SessionState,
  activity: Activity,
  seconds: number,
  dt = 1
): { state: SessionState; events: SessionEvent[] } {
  const events: SessionEvent[] = []
  let s = state
  for (let t = 0; t < seconds; t += dt) {
    const r = advance(s, { activity, dt })
    s = r.state
    events.push(...r.events)
  }
  return { state: s, events }
}

const damage = (events: SessionEvent[]): number =>
  events.reduce((sum, e) => (e.type === 'damaged' ? sum + e.amount : sum), 0)

describe('session reducer', () => {
  it('completes after the planned time when fully on-task', () => {
    const { state, events } = run(start(600), 'on', 600)
    expect(state.elapsedSeconds).toBe(600)
    expect(state.focusedSeconds).toBe(600)
    expect(state.warned).toBe(false)
    expect(events).toEqual([{ type: 'completed' }])
  })

  it('warns at the warning threshold and starts hurting at the hurt threshold', () => {
    let s = start()
    let r = run(s, 'off', BALANCE.suspicionWarnAt - 1)
    expect(r.state.alert).toBe('none')
    expect(r.events).toEqual([])

    r = run(r.state, 'off', 1)
    expect(r.state.alert).toBe('warning')
    expect(r.events).toEqual([{ type: 'alert', from: 'none', to: 'warning' }])
    s = r.state

    r = run(s, 'off', BALANCE.suspicionHurtAt - BALANCE.suspicionWarnAt)
    expect(r.state.alert).toBe('hurting')
    // Entering the hurt zone lands a hit right away.
    expect(damage(r.events)).toBe(BALANCE.damagePerHit)
    expect(r.state.partnerHp).toBe(100 - BALANCE.damagePerHit)
  })

  it('then deals damage once per secondsPerHit', () => {
    const r = run(start(), 'off', BALANCE.suspicionHurtAt + 3 * BALANCE.secondsPerHit)
    expect(r.state.partnerHp).toBe(100 - 4 * BALANCE.damagePerHit)
  })

  it('stops the alert and damage as soon as you are back on-task', () => {
    const hurt = run(start(), 'off', BALANCE.suspicionHurtAt + 2).state
    const back = advance(hurt, { activity: 'on', dt: 1 })
    expect(back.state.alert).toBe('none')
    expect(back.events).toContainEqual({ type: 'alert', from: 'hurting', to: 'none' })
    const later = run(back.state, 'on', 30)
    expect(later.state.partnerHp).toBe(hurt.partnerHp)
    expect(later.state.suspicion).toBe(0)
    // The perfect-focus bonus stays lost.
    expect(later.state.warned).toBe(true)
  })

  it('does not let you dodge by flicking back to work for a second', () => {
    let s = start()
    for (let cycle = 0; cycle < 4; cycle++) {
      s = run(s, 'off', 9).state
      s = run(s, 'on', 1).state
    }
    expect(s.warned).toBe(true)
  })

  it('freezes suspicion while neutral (e.g. looking at the Nuggetmon window)', () => {
    const before = run(start(), 'off', 8).state
    const r = run(before, 'neutral', 120)
    expect(r.state.suspicion).toBe(8)
    expect(r.state.alert).toBe('none')
    expect(r.events).toEqual([])
    expect(r.state.elapsedSeconds).toBe(128)
    expect(r.state.focusedSeconds).toBe(0)
  })

  it('pauses the hurt zone while neutral instead of re-entering it with a fresh hit', () => {
    const hurting = run(start(), 'off', BALANCE.suspicionHurtAt + 2).state
    expect(hurting.alert).toBe('hurting')
    const paused = run(hurting, 'neutral', 1)
    expect(paused.state.alert).toBe('hurting')
    expect(paused.events).toEqual([])
    expect(paused.state.hurtSeconds).toBe(hurting.hurtSeconds)
    const resumed = run(paused.state, 'off', 1)
    expect(resumed.events.filter((e) => e.type === 'alert')).toEqual([])
    expect(damage(resumed.events)).toBe(0)
  })

  it('kills the partner when HP runs out, and does not also complete', () => {
    const r = run(start(10_000, 12), 'off', 200)
    expect(r.state.partnerHp).toBe(0)
    expect(r.events.filter((e) => e.type === 'partner-died')).toHaveLength(1)
    expect(r.events.some((e) => e.type === 'completed')).toBe(false)
    expect(damage(r.events)).toBe(12)
  })

  it('never runs past the planned time, even with a huge tick', () => {
    const r = advance(start(60), { activity: 'on', dt: 500 })
    expect(r.state.elapsedSeconds).toBe(60)
    expect(r.state.focusedSeconds).toBe(60)
    expect(r.events).toEqual([{ type: 'completed' }])
  })

  it('applies several hits in one large (time-scaled) tick', () => {
    const r = advance(start(), { activity: 'off', dt: BALANCE.suspicionHurtAt + 10 })
    // Immediate hit on entering, then two more for the 10 seconds past the threshold.
    expect(damage(r.events)).toBe(3 * BALANCE.damagePerHit)
  })
})
