import { cx } from '../lib/game'
import styles from './LevelBadge.module.css'

/**
 * "Lv 4" in a small stepped tag. Screen readers hear "Level 4" instead of the letters L, V.
 * `size="lg"` is for the details card, where the level sits beside the XP bar.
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
  return (
    <span className={cx(styles.badge, styles[size], className)} data-testid="level-badge">
      <span aria-hidden="true">Lv {level}</span>
      <span className="sr-only">Level {level}</span>
    </span>
  )
}
