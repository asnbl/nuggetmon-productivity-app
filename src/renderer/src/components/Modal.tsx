import { useEffect, useRef, useState, type ReactNode } from 'react'
import { cx } from '../lib/game'
import styles from './Modal.module.css'

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

/** Open dialogs, innermost last. Only the top one reacts to the keyboard. */
const openDialogs: HTMLElement[] = []

export function Modal({
  children,
  onClose,
  label,
  className,
  testId,
  tone
}: {
  children: ReactNode
  onClose?: () => void
  label: string
  className?: string
  testId?: string
  /** `solemn`: for a death. A slow fade into a dimmer room instead of the playful pop. */
  tone?: 'solemn'
}): React.JSX.Element {
  const dialogRef = useRef<HTMLDivElement>(null)
  // Captured during the first render, before autoFocus moves focus into the dialog.
  const [opener] = useState(() =>
    document.activeElement instanceof HTMLElement ? document.activeElement : null
  )

  // Move focus inside on open; hand it back to whatever opened the dialog on close.
  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    openDialogs.push(dialog)
    if (!dialog.contains(document.activeElement)) dialog.focus()
    return () => {
      openDialogs.splice(openDialogs.indexOf(dialog), 1)
      if (opener?.isConnected) opener.focus()
    }
  }, [opener])

  // Escape closes; Tab and Shift+Tab cycle within the dialog.
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const dialog = dialogRef.current
      if (!dialog || openDialogs[openDialogs.length - 1] !== dialog) return
      if (e.key === 'Escape') {
        onClose?.()
        return
      }
      if (e.key !== 'Tab') return
      const items = [...dialog.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
        (el) => el.getClientRects().length > 0
      )
      if (items.length === 0) {
        e.preventDefault()
        dialog.focus()
        return
      }
      const first = items[0]
      const last = items[items.length - 1]
      const active = document.activeElement
      const outside = !dialog.contains(active) || active === dialog
      if (e.shiftKey && (active === first || outside)) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && (active === last || outside)) {
        e.preventDefault()
        first.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div
      className={cx(styles.backdrop, tone === 'solemn' && styles.solemnBackdrop)}
      onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}
    >
      <div
        ref={dialogRef}
        className={cx(styles.dialog, tone === 'solemn' && styles.solemn, className)}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
        data-testid={testId}
      >
        {children}
      </div>
    </div>
  )
}
