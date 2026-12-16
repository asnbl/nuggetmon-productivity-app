import { monImage } from '../lib/assets'
import { cx, rarityOf, speciesName } from '../lib/game'
import styles from './MonPortrait.module.css'

export type PortraitMood = 'idle' | 'happy' | 'worried' | 'hurt' | 'sleeping' | 'gone'

/** A Nuggetmon picture on a rarity-tinted backdrop, with an optional mood animation. */
export function MonPortrait({
  speciesId,
  size = 120,
  mood = 'idle',
  lazy = false
}: {
  speciesId: string
  size?: number
  mood?: PortraitMood
  /** Only for long grids (the Nuggetdex); eager everywhere else so portraits never pop in. */
  lazy?: boolean
}): React.JSX.Element {
  return (
    <div
      className={cx(styles.portrait, `rarity-${rarityOf(speciesId)}`, styles[mood])}
      style={{ width: size, height: size }}
    >
      <img
        src={monImage(speciesId)}
        alt={speciesName(speciesId)}
        draggable={false}
        loading={lazy ? 'lazy' : 'eager'}
      />
    </div>
  )
}
