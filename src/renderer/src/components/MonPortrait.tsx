import type { CSSProperties } from 'react'
import { PIXEL_SPRITE, isPixelArt, monImage } from '../lib/assets'
import { cx, rarityOf, speciesName } from '../lib/game'
import styles from './MonPortrait.module.css'

export type PortraitMood = 'idle' | 'happy' | 'worried' | 'hurt' | 'sleeping' | 'gone'

/** A Nuggetmon picture on a rarity-tinted backdrop, with an optional mood animation. */
export function MonPortrait({
  speciesId,
  size = 120,
  mood = 'idle',
  lazy = false,
  decorative = false
}: {
  speciesId: string
  size?: number
  mood?: PortraitMood
  /** Only for long grids (the Nuggetdex); eager everywhere else so portraits never pop in. */
  lazy?: boolean
  /** The name is already written beside it, so screen readers shouldn't hear it twice. */
  decorative?: boolean
}): React.JSX.Element {
  const pixel = isPixelArt(speciesId)
  // Pixel art gets the whole-number zoom closest to the usual art size that still clears the
  // frame, so its pixels stay square.
  const zoom = Math.max(
    1,
    Math.min(Math.round((size * 0.82) / PIXEL_SPRITE), Math.floor((size - 8) / PIXEL_SPRITE))
  )
  return (
    <div
      className={cx(
        styles.portrait,
        `rarity-${rarityOf(speciesId)}`,
        styles[mood],
        pixel && styles.pixel
      )}
      style={{ width: size, height: size, ...(pixel && ({ '--k': `${zoom}px` } as CSSProperties)) }}
    >
      <img
        src={monImage(speciesId)}
        alt={decorative ? '' : speciesName(speciesId)}
        draggable={false}
        loading={lazy ? 'lazy' : 'eager'}
      />
    </div>
  )
}
