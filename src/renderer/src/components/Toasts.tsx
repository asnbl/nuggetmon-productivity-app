import type { Toast, ToastKind } from '../lib/toast'
import { useToasts } from '../lib/toast'
import { cx } from '../lib/game'
import styles from './Toasts.module.css'

/**
 * Toasts in one visual stack, split across two live regions that are always mounted (a region
 * added together with its text often isn't announced). Errors go in the assertive one.
 */
export function Toasts(): React.JSX.Element {
  const toasts = useToasts()
  const of = (kind: ToastKind): Toast[] => toasts.filter((t) => t.kind === kind)
  return (
    <div className={styles.stack}>
      <div className={styles.region} role="alert">
        {of('error').map((t) => (
          <ToastItem key={t.id} toast={t} />
        ))}
      </div>
      <div className={styles.region} role="status" aria-live="polite">
        {of('info').map((t) => (
          <ToastItem key={t.id} toast={t} />
        ))}
      </div>
    </div>
  )
}

function ToastItem({ toast }: { toast: Toast }): React.JSX.Element {
  return (
    <div
      className={cx(
        styles.toast,
        toast.kind === 'error' && styles.error,
        toast.leaving && styles.leaving
      )}
      data-testid="toast"
    >
      {toast.message}
    </div>
  )
}
