import type { Rarity } from '@shared/types'

/** One wobble of the machine; the rarer the capsule inside, the more wobbles. */
const SHAKE_CYCLE_MS = 180

/** The rarer the capsule, the bigger the build-up: longer, harder shaking and a brighter burst. */
export const STAGING: Record<Rarity, { shakes: number; degrees: number; openMs: number }> = {
  common: { shakes: 5, degrees: 2.2, openMs: 450 },
  rare: { shakes: 7, degrees: 2.8, openMs: 500 },
  epic: { shakes: 10, degrees: 3.4, openMs: 650 },
  legendary: { shakes: 15, degrees: 4.2, openMs: 1000 }
}

export const shakeMs = (rarity: Rarity): number => STAGING[rarity].shakes * SHAKE_CYCLE_MS
