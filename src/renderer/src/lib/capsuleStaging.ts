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

/**
 * After the shake, the capsule falls out of the chute for CAPSULE_FALL_MS, hits the tray, then
 * hops once for CAPSULE_HOP_MS. The machine sound times its clunk to the end of the fall, so the
 * capsule's CSS takes both lengths from here rather than repeating them.
 */
export const CAPSULE_FALL_MS = 435
export const CAPSULE_HOP_MS = 315

/** Reduced motion keeps the beats but drops the wait. Its capsule lands without falling. */
const REDUCED = { shakeMs: 250, openMs: 150 }

/** How long each beat of the show lasts, and when (from the start of the shake) the capsule lands. */
export function stageTimes(
  rarity: Rarity,
  reduceMotion: boolean
): { shakeMs: number; landMs: number; openMs: number } {
  if (reduceMotion) return { ...REDUCED, landMs: REDUCED.shakeMs }
  const shakeMs = STAGING[rarity].shakes * SHAKE_CYCLE_MS
  return { shakeMs, landMs: shakeMs + CAPSULE_FALL_MS, openMs: STAGING[rarity].openMs }
}
