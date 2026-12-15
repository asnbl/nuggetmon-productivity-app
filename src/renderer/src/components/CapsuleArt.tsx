import type { ReactNode } from 'react'
import { cx } from '../lib/game'
import styles from './CapsuleArt.module.css'

/**
 * A capsule drawn to match the ones in the machine art: two soft halves split on a slant,
 * lit from the top left. It fills its parent; set `--capsule` on an ancestor for the colour.
 */
export function CapsuleArt({
  className,
  children
}: {
  className?: string
  /** Drawn on top of the capsule, centred (e.g. a "?"). */
  children?: ReactNode
}): React.JSX.Element {
  return (
    <span className={cx(styles.capsule, className)}>
      <span className={styles.shell}>
        <span className={styles.top} />
        <span className={styles.bottom} />
      </span>
      <span className={styles.shade} />
      {children && <span className={styles.content}>{children}</span>}
    </span>
  )
}
