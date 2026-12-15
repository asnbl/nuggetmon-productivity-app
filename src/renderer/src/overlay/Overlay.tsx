import { useEffect, useState } from 'react'
import type { OverlayView } from '@shared/types'
import { HpBar } from '../components/HpBar'
import { UI, monImage } from '../lib/assets'
import { cx } from '../lib/game'
import styles from './Overlay.module.css'

/** Contents of the always-on-top "watching you" window. */
export function Overlay(): React.JSX.Element | null {
  const [view, setView] = useState<OverlayView | null>(null)

  useEffect(() => window.nuggetmon.onOverlay(setView), [])

  if (!view) return null

  const message =
    view.kind === 'died'
      ? `${view.name} has left you…`
      : view.kind === 'hurting'
        ? `${view.name} is losing HP!`
        : `${view.name} is watching you!!`

  const sub =
    view.kind === 'died'
      ? 'Their HP ran out.'
      : view.kind === 'hurting'
        ? 'Get back to work, quick!'
        : view.appName
          ? `${view.appName} isn't on your list…`
          : 'Get back to work!'

  return (
    <div
      className={cx(styles.card, styles[view.kind])}
      style={{ backgroundImage: `url(${UI.overlayBg})` }}
    >
      <div className={styles.bubble}>
        <strong>{message}</strong>
        <span>{sub}</span>
      </div>
      {view.kind !== 'warning' && (
        <div className={styles.hp}>
          <HpBar hp={view.hp} maxHp={view.maxHp} size="sm" />
        </div>
      )}
      <img className={styles.mon} src={monImage(view.speciesId)} alt="" draggable={false} />
    </div>
  )
}
