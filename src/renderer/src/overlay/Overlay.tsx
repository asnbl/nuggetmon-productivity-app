import { useEffect, useState } from 'react'
import { BALANCE } from '@shared/balance'
import { dangerCountdown } from '@shared/danger'
import type { OverlayView } from '@shared/types'
import { formatClock } from '@shared/util'
import { Blocks } from '../components/Blocks'
import { HpBar } from '../components/HpBar'
import { UI, isPixelArt, monImage } from '../lib/assets'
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
      ? view.appName
        ? `Lost to ${view.appName}.`
        : 'Their HP ran out.'
      : view.kind === 'hurting'
        ? view.appName
          ? `${view.appName} is costing HP. Back to work!`
          : 'Get back to work, quick!'
        : view.appName
          ? `${view.appName} isn't on your list…`
          : 'Get back to work!'

  // How long until it gets worse: the first hit while warning, the next hit while hurting.
  // Same scale as the bar in the main window.
  const countdown = view.kind === 'died' ? null : dangerCountdown(view)
  const countdownLabel = countdown?.kind === 'hit' ? `−${BALANCE.damagePerHit} HP in` : 'HP loss in'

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
          <HpBar name={view.name} hp={view.hp} maxHp={view.maxHp} size="sm" />
        </div>
      )}
      {countdown && (
        <div className={styles.timer}>
          <span>
            {countdownLabel} <strong>{formatClock(countdown.seconds)}</strong>
          </span>
          <div className={styles.timerTrack}>
            <Blocks
              count={countdown.blocks}
              lit={Math.ceil(countdown.seconds)}
              on={styles.timerOn}
            />
          </div>
        </div>
      )}
      <img
        className={cx(styles.mon, isPixelArt(view.speciesId) && styles.pixel)}
        src={monImage(view.speciesId)}
        alt=""
        draggable={false}
      />
    </div>
  )
}
