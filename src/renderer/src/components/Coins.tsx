import { UI } from '../lib/assets'
import { cx } from '../lib/game'
import styles from './Coins.module.css'

/** A nugget amount with the coin icon. */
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
  return (
    <span className={cx(styles.coins, styles[size], className)}>
      <img src={UI.coin} alt="" draggable={false} />
      <span data-testid={testId}>{amount}</span>
    </span>
  )
}
