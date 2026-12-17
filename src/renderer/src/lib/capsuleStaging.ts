import type { Rarity } from '@shared/types'

/** One wobble of the machine; the rarer the capsule inside, the more wobbles. */
const SHAKE_CYCLE_MS = 180

/**
 * The rarer the capsule, the bigger the build-up: longer, harder shaking and a brighter burst.
 * `pixels` is how far the machine jolts each way, in pixels of its art.
 */
export const STAGING: Record<Rarity, { shakes: number; pixels: number; openMs: number }> = {
  common: { shakes: 5, pixels: 1, openMs: 450 },
  rare: { shakes: 7, pixels: 1, openMs: 500 },
  epic: { shakes: 10, pixels: 2, openMs: 650 },
  legendary: { shakes: 15, pixels: 3, openMs: 1000 }
}

export const shakeMs = (rarity: Rarity): number => STAGING[rarity].shakes * SHAKE_CYCLE_MS
