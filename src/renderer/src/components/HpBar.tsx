import { cx } from '../lib/game'
import styles from './HpBar.module.css'

export function HpBar({
  name,
  hp,
  maxHp,
  size = 'md',
  showLabel = true
}: {
  /** Whose HP this is; screen readers hear "Kirby's HP" rather than a list of "HP" meters. */
  name: string
  hp: number
  maxHp: number
  size?: 'sm' | 'md' | 'lg'
  showLabel?: boolean
}): React.JSX.Element {
  const ratio = maxHp > 0 ? Math.max(0, Math.min(1, hp / maxHp)) : 0
  const tone = ratio > 0.5 ? styles.high : ratio > 0.25 ? styles.mid : styles.low
  return (
    <div className={cx(styles.wrap, styles[size])}>
      {showLabel && (
        <span className={styles.label}>
          HP <strong>{Math.ceil(hp)}</strong>/{maxHp}
        </span>
      )}
      <div
        className={styles.track}
        role="meter"
        aria-label={`${name}'s HP`}
        aria-valuemin={0}
        aria-valuemax={maxHp}
        aria-valuenow={Math.ceil(hp)}
      >
        <div className={cx(styles.fill, tone)} style={{ width: `${ratio * 100}%` }} />
      </div>
    </div>
  )
}
