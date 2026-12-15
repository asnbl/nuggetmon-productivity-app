import { monImage } from '../lib/assets'
import { cx, rarityOf, speciesName } from '../lib/game'
import styles from './MonPortrait.module.css'

export type PortraitMood = 'idle' | 'happy' | 'worried' | 'hurt' | 'sleeping' | 'gone' | 'unknown'

/** A Nuggetmon picture on a rarity-tinted backdrop, with an optional mood animation. */
export function MonPortrait({
  speciesId,
  size = 120,
  mood = 'idle',
  backdrop = true,
  lazy = false,
  alt
}: {
  speciesId: string
  size?: number
  mood?: PortraitMood
  backdrop?: boolean
  /** Only for long grids (the Nuggetdex); eager everywhere else so portraits never pop in. */
  lazy?: boolean
  alt?: string
}): React.JSX.Element {
  return (
    <div
      className={cx(
        styles.portrait,
        `rarity-${rarityOf(speciesId)}`,
        backdrop && styles.backdrop,
        styles[mood]
      )}
      style={{ width: size, height: size }}
    >
      <img
        src={monImage(speciesId)}
        alt={mood === 'unknown' ? 'Undiscovered Nuggetmon' : (alt ?? speciesName(speciesId))}
        draggable={false}
        loading={lazy ? 'lazy' : 'eager'}
      />
    </div>
  )
}
