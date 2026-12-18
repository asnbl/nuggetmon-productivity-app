import { BALANCE } from '@shared/balance'
import { cx } from '../lib/game'
import styles from './LevelBadge.module.css'

/**
 * "Lv 4" in a small stepped tag. Screen readers hear "Level 4" instead of the letters L, V.
 * At the level cap it reads "Lv X" in rainbow. `size="lg"` is for the details card, where the
 * level sits beside the XP bar.
 */
export function LevelBadge({
  level,
  size = 'sm',
  className
}: {
  level: number
  size?: 'sm' | 'lg'
  className?: string
}): React.JSX.Element {
  const maxed = level >= BALANCE.maxLevel
  return (
    <span
      className={cx(styles.badge, styles[size], maxed && styles.max, className)}
      data-testid="level-badge"
    >
      <span aria-hidden="true">Lv {maxed ? 'X' : level}</span>
      <span className="sr-only">{maxed ? `Level ${level}, the highest` : `Level ${level}`}</span>
    </span>
  )
}
