import { describe, expect, it } from 'vitest'
import { BALANCE } from '@shared/balance'
import {
  dangerCountdown,
  secondsUntilCalm,
  secondsUntilHurt,
  secondsUntilNextHit
} from '@shared/danger'

describe('danger countdowns', () => {
  it('counts down to HP loss over the whole suspicion range', () => {
    const fresh = dangerCountdown({
      secondsToHurt: secondsUntilHurt({ suspicion: 0, alert: 'none' }),
      secondsToNextHit: null
    })
    expect(fresh).toEqual({ kind: 'hurt', seconds: BALANCE.suspicionHurtAt, ratio: 1 })

    // At the warning line the bar is half gone, in the popup as well as the main window.
    const warned = dangerCountdown({
      secondsToHurt: secondsUntilHurt({ suspicion: BALANCE.suspicionWarnAt, alert: 'warning' }),
      secondsToNextHit: null
    })
    expect(warned?.seconds).toBe(BALANCE.suspicionHurtAt - BALANCE.suspicionWarnAt)
    expect(warned?.ratio).toBeCloseTo(
      (BALANCE.suspicionHurtAt - BALANCE.suspicionWarnAt) / BALANCE.suspicionHurtAt
    )
  })

  it('counts down to the next hit while hurting', () => {
    const hurting = { suspicion: 30, alert: 'hurting' as const, hurtSeconds: 2 }
    expect(secondsUntilHurt(hurting)).toBeNull()
    const countdown = dangerCountdown({
      secondsToHurt: secondsUntilHurt(hurting),
      secondsToNextHit: secondsUntilNextHit(hurting)
    })
    expect(countdown).toEqual({
      kind: 'hit',
      seconds: BALANCE.secondsPerHit - 2,
      ratio: (BALANCE.secondsPerHit - 2) / BALANCE.secondsPerHit
    })
  })

  it('has nothing to count down to without a threat', () => {
    expect(dangerCountdown({ secondsToHurt: null, secondsToNextHit: null })).toBeNull()
  })

  it('takes as long to calm down as suspicion built up', () => {
    expect(secondsUntilCalm({ suspicion: 38 })).toBe(38)
    expect(secondsUntilCalm({ suspicion: 0 })).toBe(0)
  })
})
