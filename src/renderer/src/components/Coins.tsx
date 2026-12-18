import { formatCount } from '@shared/util'
import { UI } from '../lib/assets'
import { cx } from '../lib/game'
import styles from './Coins.module.css'

/**
 * A nugget amount with the coin icon. Screen readers hear the unit the coin shows.
 *
 * Numbers are shortened past 100,000 (1.23M) so a hoard can't push the header off the edge of a
 * small window; the exact figure stays in the tooltip and in what screen readers hear. Strings
 * ("+5") are shown as given.
 */
export function Coins({
  amount,
  size = 'md',
  className,
  testId
}: {
  amount: number | string
  size?: 'sm' | 'md' | 'lg'
  className?: string
  testId?: string
}): React.JSX.Element {
  const unit = Math.abs(Number(amount)) === 1 ? 'nugget' : 'nuggets'
  const shown = typeof amount === 'number' ? formatCount(amount) : amount
  const exact = typeof amount === 'number' ? amount.toLocaleString() : amount
  const shortened = shown !== exact
  return (
    <span
      className={cx(styles.coins, styles[size], className)}
      title={shortened ? `${exact} ${unit}` : undefined}
    >
      <img src={UI.coin} alt="" draggable={false} />
      <span data-testid={testId} aria-hidden={shortened || undefined}>
        {shown}
      </span>
      <span className="sr-only">
        {' '}
        {shortened ? `${exact} ` : ''}
        {unit}
      </span>
    </span>
  )
}
