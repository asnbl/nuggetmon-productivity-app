import type { ReactNode } from 'react'
import styles from './CountdownRing.module.css'

const SIZE = 260
const STROKE = 16
const RADIUS = (SIZE - STROKE) / 2
const CIRCUMFERENCE = 2 * Math.PI * RADIUS

/** Circular progress ring; `progress` is 0 → 1 (elapsed fraction). */
export function CountdownRing({
  progress,
  color,
  children
}: {
  progress: number
  color: string
  children: ReactNode
}): React.JSX.Element {
  const clamped = Math.max(0, Math.min(1, progress))
  return (
    <div className={styles.ring} style={{ width: SIZE, height: SIZE }}>
      <svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden="true">
        <circle
          cx={SIZE / 2}
          cy={SIZE / 2}
          r={RADIUS}
          fill="none"
          stroke="rgba(56, 6, 6, 0.08)"
          strokeWidth={STROKE}
        />
        <circle
          className={styles.progress}
          cx={SIZE / 2}
          cy={SIZE / 2}
          r={RADIUS}
          fill="none"
          stroke={color}
          strokeWidth={STROKE}
          strokeLinecap="round"
          strokeDasharray={CIRCUMFERENCE}
          strokeDashoffset={CIRCUMFERENCE * clamped}
          transform={`rotate(-90 ${SIZE / 2} ${SIZE / 2})`}
        />
      </svg>
      <div className={styles.center}>{children}</div>
    </div>
  )
}
