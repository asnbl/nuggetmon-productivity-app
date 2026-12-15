import { useEffect, type ReactNode } from 'react'
import { cx } from '../lib/game'
import styles from './Modal.module.css'

export function Modal({
  children,
  onClose,
  label,
  className,
  testId
}: {
  children: ReactNode
  onClose?: () => void
  label: string
  className?: string
  testId?: string
}): React.JSX.Element {
  useEffect(() => {
    if (!onClose) return
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div
      className={styles.backdrop}
      onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}
    >
      <div
        className={cx(styles.dialog, className)}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        data-testid={testId}
      >
        {children}
      </div>
    </div>
  )
}
