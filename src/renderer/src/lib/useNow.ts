import { bonusReadyAt } from '@shared/mons'
import type { OwnedMon } from '@shared/types'
import { useSyncExternalStore } from 'react'

/*
 * One shared clock for countdowns: a single interval, started while anything is listening, so
 * every card on screen ticks over together.
 */
let now = Date.now()
const listeners = new Set<() => void>()
let timer: ReturnType<typeof setInterval> | null = null

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  if (!timer) {
    now = Date.now()
    timer = setInterval(() => {
      now = Date.now()
      for (const l of listeners) l()
    }, 250)
  }
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0 && timer) {
      clearInterval(timer)
      timer = null
    }
  }
}

/** The current time, refreshed a few times a second while the component is mounted. */
export function useNow(): number {
  return useSyncExternalStore(subscribe, () => now)
}

/** Seconds until this Nuggetmon's daily bonus is back, or 0 if it's ready now. */
export function useBonusWait(mon: Pick<OwnedMon, 'bonusClaimedAt'>): number {
  const now = useNow()
  return Math.max(0, Math.ceil((bonusReadyAt(mon) - now) / 1000))
}
