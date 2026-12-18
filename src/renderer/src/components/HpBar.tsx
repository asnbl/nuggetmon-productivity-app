import { BALANCE } from '@shared/balance'
import { cx } from '../lib/game'
import { Blocks } from './Blocks'
import styles from './HpBar.module.css'

export function HpBar({
  name,
  hp,
  maxHp,
  size = 'md',
  from
}: {
  /** Whose HP this is; screen readers hear "Kirby's HP" rather than a list of "HP" meters. */
  name: string
  hp: number
  maxHp: number
  size?: 'sm' | 'md' | 'lg'
  /** HP before a change. The blocks it gained or lost are tinted so the change is visible. */
  from?: number
}): React.JSX.Element {
  const ratio = maxHp > 0 ? Math.max(0, Math.min(1, hp / maxHp)) : 0
  const tone = ratio > 0.5 ? styles.high : ratio > 0.25 ? styles.mid : styles.low
  // One block per hit of damage, so a hit always takes exactly one block. Any HP left lights
  // a block; the epsilon stops float error (0.95 * 20 = 19.000…04) lighting an extra one.
  const blocks = Math.max(1, Math.round(maxHp / BALANCE.damagePerHit))
  const litAt = (value: number): number => {
    const r = maxHp > 0 ? Math.max(0, Math.min(1, value / maxHp)) : 0
    return Math.ceil(r * blocks - 1e-9)
  }
  const lit = litAt(hp)
  const before = from === undefined ? lit : litAt(from)
  const zone =
    before < lit
      ? { from: before, to: lit, className: styles.gained }
      : before > lit
        ? { from: lit, to: before, className: styles.lost }
        : undefined
  return (
    <div className={cx(styles.wrap, styles[size])}>
      <span className={styles.label}>
        HP <strong>{Math.ceil(hp)}</strong>/{maxHp}
      </span>
      <div
        className={styles.track}
        role="meter"
        aria-label={`${name}'s HP`}
        aria-valuemin={0}
        aria-valuemax={maxHp}
        aria-valuenow={Math.ceil(hp)}
      >
        <Blocks count={blocks} lit={lit} on={tone} zone={zone} />
      </div>
    </div>
  )
}
