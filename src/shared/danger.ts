import { BALANCE } from './balance'
import type { SessionState } from './types'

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
