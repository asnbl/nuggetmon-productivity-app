import type { ReactNode } from 'react'
import { cx } from '../lib/game'
import styles from './CountdownRing.module.css'

const BLOCK = 16
const GAP = 4

/**
 * The time left, drawn as a square track of blocks around the clock. Blocks go out one by
 * one, clockwise from the top, as `progress` (the elapsed fraction, 0 → 1) grows.
 */
export function CountdownRing({
  progress,
  color,
  size = 260,
  children
}: {
  progress: number
  color: string
  size?: number
  children: ReactNode
}): React.JSX.Element {
  const perSide = Math.max(2, Math.round((size + GAP) / (BLOCK + GAP)))
  const block = Math.floor((size - (perSide - 1) * GAP) / perSide)
  const inset = (size - perSide * block - (perSide - 1) * GAP) / 2
  const cells = trackCells(perSide)
  const gone = Math.floor(Math.max(0, Math.min(1, progress)) * cells.length)
  const at = (i: number): number => inset + i * (block + GAP)

  return (
    <div className={styles.ring} style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        {cells.map(([col, row], i) => (
          <rect
            key={i}
            className={cx(styles.block, i === gone && styles.next)}
            x={at(col)}
            y={at(row)}
            width={block}
            height={block}
            fill={i < gone ? 'rgba(56, 6, 6, 0.08)' : color}
          />
        ))}
      </svg>
      <div className={styles.center}>{children}</div>
    </div>
  )
}

/** Grid positions around the edge of an n×n square, clockwise from the middle of the top. */
function trackCells(n: number): Array<[number, number]> {
  const edge: Array<[number, number]> = []
  for (let c = 0; c < n; c++) edge.push([c, 0])
  for (let r = 1; r < n; r++) edge.push([n - 1, r])
  for (let c = n - 2; c >= 0; c--) edge.push([c, n - 1])
  for (let r = n - 2; r > 0; r--) edge.push([0, r])
  const start = Math.floor((n - 1) / 2)
  return [...edge.slice(start), ...edge.slice(0, start)]
}
