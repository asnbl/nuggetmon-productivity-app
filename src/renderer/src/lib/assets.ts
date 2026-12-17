import { getSpecies } from '@shared/roster'
import type { Rarity } from '@shared/types'

// Relative URLs work both on the Vite dev server and from file:// in a packaged build.
export const UI = {
  // The logo is Nugget's own sprite.
  logo: './nuggetmon/nugget.png',
  coin: './ui/coin.png',
  machine: './ui/capsule-machine.png',
  overlayBg: './ui/overlay-bg.png'
} as const

/** The reveal rays for a rarity: four frames side by side, 208×208 pixels each. */
export function raysImage(rarity: Rarity): string {
  return `./ui/rays-${rarity}.png`
}

export function monImage(speciesId: string): string {
  return `./${getSpecies(speciesId)?.image ?? 'nuggetmon/nugget.png'}`
}

/** Pixel-art sprites are 32×32 and must be shown at a whole-number zoom. */
export const PIXEL_SPRITE = 32

export function isPixelArt(speciesId: string): boolean {
  return getSpecies(speciesId)?.pixel === true
}
