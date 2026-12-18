import { cx } from '../lib/game'
import { PixelSprite } from './PixelSprite'
import styles from './Icons.module.css'

/*
 * Small pixel icons, drawn on the same grid as the rest of the art instead of borrowed from the
 * font. '#' takes the text colour, so each icon follows its button's colour and hover.
 */

/** 9×8. Filled: an ink outline round a red heart with a glint; empty: just the outline. */
const HEART_FULL = [
  '.##...##.',
  '#wo#.#oo#',
  '#woo#ooo#',
  '#ooooooo#',
  '.#ooooo#.',
  '..#ooo#..',
  '...#o#...',
  '....#....'
] as const

const HEART_EMPTY = [
  '.##...##.',
  '#..#.#..#',
  '#...#...#',
  '#.......#',
  '.#.....#.',
  '..#...#..',
  '...#.#...',
  '....#....'
] as const

const HEART_CLASSES = { '#': styles.ink, o: styles.heartFill, w: styles.glint }

/** A favourite. Not a star: the star means "partner". */
export function HeartIcon({
  filled,
  className
}: {
  filled: boolean
  className?: string
}): React.JSX.Element {
  return (
    <PixelSprite
      rows={filled ? HEART_FULL : HEART_EMPTY}
      classes={HEART_CLASSES}
      className={cx(styles.heart, className)}
    />
  )
}

/** 7×7. One row per line, so the picture stays readable. */
// prettier-ignore
const STAR = [
  '...#...',
  '..###..',
  '#######',
  '.#####.',
  '..###..',
  '.##.##.',
  '##...##'
] as const

const INK = { '#': styles.ink }

/** The partner. */
export function StarIcon({ className }: { className?: string }): React.JSX.Element {
  return <PixelSprite rows={STAR} classes={INK} className={cx(styles.small, className)} />
}

/** 7×7, the point at the bottom left. */
// prettier-ignore
const PENCIL = [
  '.....##',
  '....###',
  '...###.',
  '..###..',
  '.###...',
  '.##....',
  '#......'
] as const

/** Rename. */
export function PencilIcon({ className }: { className?: string }): React.JSX.Element {
  return <PixelSprite rows={PENCIL} classes={INK} className={cx(styles.small, className)} />
}
