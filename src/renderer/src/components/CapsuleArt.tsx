import type { ReactNode } from 'react'
import { cx } from '../lib/game'
import { PixelSprite } from './PixelSprite'
import styles from './CapsuleArt.module.css'

/** A 16×16 pixel capsule like the ones in the machine: two halves split on a stepped slant. */
const ROWS = [
  '......oooo......',
  '....oocccdoo....',
  '...occcccccdo...',
  '..ocllccccccdo..',
  '.ocllccccccccdo.',
  '.oclccccccccddo.',
  'occcccccccddwwgo',
  'occcccccddwwwwgo',
  'occcccddwwwwwwgo',
  'occcddwwwwwwwggo',
  '.oddwwwwwwwwwgo.',
  '.owwwwwwwwwwggo.',
  '..owwwwwwwwggo..',
  '...oggwwwgggo...',
  '....ooggggoo....',
  '......oooo......'
] as const

const CLASSES = {
  o: styles.outline,
  c: styles.top,
  d: styles.topShade,
  l: styles.topLight,
  w: styles.bottom,
  g: styles.bottomShade
}

/**
 * A capsule drawn as pixel art to match the machine. It fills its parent; set `--capsule` on an
 * ancestor for the colour of its top half. Shown at whole multiples of 16px it stays crisp.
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
      <PixelSprite rows={ROWS} classes={CLASSES} className={styles.sprite} />
      {children && <span className={styles.content}>{children}</span>}
    </span>
  )
}
