import { useToasts } from '../lib/toast'
import styles from './Toasts.module.css'

export function Toasts(): React.JSX.Element {
  const toasts = useToasts()
  return (
    <div className={styles.stack} role="status" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={styles.toast}>
          {t.message}
        </div>
      ))}
    </div>
  )
}
