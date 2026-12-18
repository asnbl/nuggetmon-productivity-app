import { partnerBonusFor } from '@shared/mons'
import type { OwnedMon } from '@shared/types'
import { formatClock, formatCount } from '@shared/util'
import { cx } from '../lib/game'
import { useBonusWait } from '../lib/useNow'
import { PixelSprite } from './PixelSprite'
import styles from './PartnerBonus.module.css'

// prettier-ignore
const CHECK = [
  '......#',
  '.....##',
  '#...##.',
  '##.##..',
  '.###...',
  '..#....'
] as const

const INK = { '#': styles.ink }

/**
 * The daily partner bonus at a glance: a check and what it's worth while it's ready, or how
 * long until it recharges.
 */
export function BonusStatus({
  mon,
  className
}: {
  mon: OwnedMon
  className?: string
}): React.JSX.Element {
  const wait = useBonusWait(mon)
  const amount = formatCount(partnerBonusFor(mon.level))
  return wait === 0 ? (
    <span
      className={cx(styles.status, styles.ready, className)}
      title={`Finish a session together today for +${amount} nuggets`}
      data-testid="bonus-ready"
    >
      <PixelSprite rows={CHECK} classes={INK} className={styles.check} />
      Bonus +{amount}
    </span>
  ) : (
    <span
      className={cx(styles.status, styles.cooldown, className)}
      title="Daily bonus used. It recharges at midnight."
      data-testid="bonus-cooldown"
    >
      Bonus in <span className={styles.clock}>{formatClock(wait)}</span>
    </span>
  )
}
