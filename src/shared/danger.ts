import { BALANCE } from './balance'
import type { SessionState } from './types'
import { clamp } from './util'

/*
 * How close the partner is to getting hurt, for countdowns in the main window and the
 * warning popup. Values are session seconds (the same clock the session timer shows).
 */

/** Off-task seconds left before HP loss starts, or null once it has started. */
export function secondsUntilHurt(s: Pick<SessionState, 'suspicion' | 'alert'>): number | null {
  if (s.alert === 'hurting') return null
  return Math.max(0, BALANCE.suspicionHurtAt - s.suspicion)
}

/** While losing HP: seconds until the next hit lands, otherwise null. */
export function secondsUntilNextHit(s: Pick<SessionState, 'hurtSeconds' | 'alert'>): number | null {
  if (s.alert !== 'hurting') return null
  return Math.max(0, BALANCE.secondsPerHit - s.hurtSeconds)
}

/**
 * Seconds on task until suspicion has fully faded. It drains as fast as it built up, so a
 * long slip lingers: slipping again before then brings the warning, or the HP loss, sooner.
 */
export function secondsUntilCalm(s: Pick<SessionState, 'suspicion'>): number {
  return Math.max(0, s.suspicion)
}

export interface DangerCountdown {
  /** `hurt`: HP loss starts when it runs out. `hit`: the next hit lands. */
  kind: 'hurt' | 'hit'
  seconds: number
  /** How full the draining bar is, 1 → 0. */
  ratio: number
}

/**
 * The next thing that gets worse, drawn on one scale everywhere: "HP loss in" drains over
 * the whole suspicion range, so suspicion left over from an earlier slip shows as a bar
 * that is already part-drained.
 */
export function dangerCountdown(t: {
  secondsToHurt: number | null
  secondsToNextHit: number | null
}): DangerCountdown | null {
  if (t.secondsToNextHit !== null) {
    const seconds = t.secondsToNextHit
    return { kind: 'hit', seconds, ratio: clamp(seconds / BALANCE.secondsPerHit, 0, 1) }
  }
  if (t.secondsToHurt !== null) {
    const seconds = t.secondsToHurt
    return { kind: 'hurt', seconds, ratio: clamp(seconds / BALANCE.suspicionHurtAt, 0, 1) }
  }
  return null
}
