import type { ReactNode } from 'react'
import styles from './CountdownRing.module.css'

const STROKE = 16

/** Circular progress ring; `progress` is 0 → 1 (elapsed fraction). */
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
  const radius = (size - STROKE) / 2
  const circumference = 2 * Math.PI * radius
  const clamped = Math.max(0, Math.min(1, progress))
  return (
    <div className={styles.ring} style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="rgba(56, 6, 6, 0.08)"
          strokeWidth={STROKE}
        />
        <circle
          className={styles.progress}
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth={STROKE}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * clamped}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </svg>
      <div className={styles.center}>{children}</div>
    </div>
  )
}
