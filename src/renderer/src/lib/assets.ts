import { getSpecies } from '@shared/roster'

// Relative URLs work both on the Vite dev server and from file:// in a packaged build.
export const UI = {
  logo: './ui/logo.png',
  coin: './ui/coin.png',
  machine: './ui/capsule-machine.png',
  overlayBg: './ui/overlay-bg.png',
  refresh: './ui/refresh.png'
} as const

export function monImage(speciesId: string): string {
  return `./${getSpecies(speciesId)?.image ?? 'nuggetmon/nugget.png'}`
}
