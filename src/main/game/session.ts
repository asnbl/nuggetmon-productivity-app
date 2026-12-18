import { BALANCE } from '@shared/balance'
import type { Activity, Alert, SessionState } from '@shared/types'

export type SessionEvent =
  | { type: 'alert'; from: Alert; to: Alert }
  | { type: 'damaged'; amount: number; hp: number }
  | { type: 'partner-died' }
  | { type: 'completed' }

export interface TickInput {
  activity: Activity
  /** Session seconds that passed since the previous tick (already clamped and time-scaled). */
  dt: number
}

type Tuning = Pick<
  typeof BALANCE,
  'suspicionWarnAt' | 'suspicionHurtAt' | 'damagePerHit' | 'secondsPerHit'
>

export function createSession(params: {
  id: string
  now: number
  plannedSeconds: number
  partnerUid: string
  partnerHp: number
}): SessionState {
  return {
    id: params.id,
    startedAt: params.now,
    plannedSeconds: params.plannedSeconds,
    elapsedSeconds: 0,
    focusedSeconds: 0,
    offTaskSeconds: 0,
    suspicion: 0,
    hurtSeconds: 0,
    partnerUid: params.partnerUid,
    partnerHp: params.partnerHp,
    hpLost: 0,
    warned: false,
    activity: 'neutral',
    alert: 'none'
  }
}

export function alertFor(activity: Activity, suspicion: number, tuning: Tuning = BALANCE): Alert {
  if (activity !== 'off') return 'none'
  if (suspicion >= tuning.suspicionHurtAt) return 'hurting'
  if (suspicion >= tuning.suspicionWarnAt) return 'warning'
  return 'none'
}

/**
 * Advance a session by one tick. Pure: returns the next state plus what happened.
 *
 * Suspicion rises while off-task, falls while on-task and is frozen while neutral, so
 * flicking back to work for a second doesn't wipe the slate clean. The partner only
 * hurts while you're actually off-task, so returning to work stops the overlay and the
 * damage immediately; neutral time pauses both where they are.
 */
export function advance(
  state: SessionState,
  input: TickInput,
  tuning: Tuning = BALANCE
): { state: SessionState; events: SessionEvent[] } {
  const events: SessionEvent[] = []
  const remaining = Math.max(0, state.plannedSeconds - state.elapsedSeconds)
  const dt = Math.min(Math.max(0, input.dt), remaining)
  const next: SessionState = {
    ...state,
    activity: input.activity,
    elapsedSeconds: state.elapsedSeconds + dt
  }

  if (input.activity === 'on') {
    next.focusedSeconds += dt
    next.suspicion = Math.max(0, next.suspicion - dt)
  } else if (input.activity === 'off') {
    next.offTaskSeconds += dt
    next.suspicion += dt
  }

  // Neutral time (the taskbar, Start, Nuggetmon itself) freezes the partner's reaction along
  // with suspicion, so clicking the taskbar between two off-task apps doesn't reset the alert
  // and re-enter the hurt zone with a fresh hit.
  next.alert =
    input.activity === 'neutral' ? state.alert : alertFor(next.activity, next.suspicion, tuning)
  if (next.alert !== state.alert) events.push({ type: 'alert', from: state.alert, to: next.alert })
  if (next.alert !== 'none') next.warned = true

  if (input.activity === 'neutral') {
    next.hurtSeconds = state.hurtSeconds
  } else if (next.alert === 'hurting') {
    // Only the part of this tick spent past the threshold counts toward damage.
    const overThreshold = Math.min(dt, next.suspicion - tuning.suspicionHurtAt)
    // Entering the hurt zone lands a hit straight away; after that, one every secondsPerHit.
    let pending =
      state.alert === 'hurting'
        ? state.hurtSeconds + overThreshold
        : tuning.secondsPerHit + overThreshold
    while (pending >= tuning.secondsPerHit && next.partnerHp > 0) {
      pending -= tuning.secondsPerHit
      const amount = Math.min(tuning.damagePerHit, next.partnerHp)
      next.partnerHp -= amount
      next.hpLost += amount
      events.push({ type: 'damaged', amount, hp: next.partnerHp })
    }
    next.hurtSeconds = pending
  } else {
    next.hurtSeconds = 0
  }

  if (next.partnerHp <= 0) {
    if (state.partnerHp > 0) events.push({ type: 'partner-died' })
  } else if (next.elapsedSeconds >= next.plannedSeconds) {
    events.push({ type: 'completed' })
  }

  return { state: next, events }
}
