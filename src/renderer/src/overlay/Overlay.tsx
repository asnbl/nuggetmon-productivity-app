import { useEffect, useState, type ReactNode } from 'react'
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

  const sub = subLine(view)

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
      <div className={styles.panels}>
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
      </div>
      <div className={styles.stage}>
        <img
          className={cx(styles.mon, isPixelArt(view.speciesId) && styles.pixel)}
          src={monImage(view.speciesId)}
          alt=""
          draggable={false}
        />
      </div>
    </div>
  )
}

/**
 * What's wrong and what to do about it, under the headline. Only the app's name is cut short
 * when it's long, never the instruction after it.
 */
function subLine(view: OverlayView): ReactNode {
  const app = view.appName && <b className={styles.app}>{view.appName}</b>
  if (view.kind === 'died') return app ? <>Lost to {app}.</> : 'Their HP ran out.'
  if (view.kind === 'hurting') {
    return app ? <>{app} is costing HP. Back to work!</> : 'Get back to work, quick!'
  }
  if (!app) return 'Get back to work!'
  return view.keywordMiss ? (
    <>{app} doesn&apos;t match your keywords…</>
  ) : (
    <>{app} isn&apos;t on your list…</>
  )
}
