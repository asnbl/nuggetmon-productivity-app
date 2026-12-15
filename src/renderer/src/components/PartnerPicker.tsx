import type { GameView } from '@shared/types'
import { cx, monName, speciesName } from '../lib/game'
import { act } from '../lib/toast'
import { HpBar } from './HpBar'
import { Modal } from './Modal'
import { MonPortrait } from './MonPortrait'
import styles from './PartnerPicker.module.css'

/** Pick who keeps watch next, without leaving the Focus page. */
export function PartnerPicker({
  view,
  onClose
}: {
  view: GameView
  onClose: () => void
}): React.JSX.Element {
  const living = view.mons
    .filter((m) => m.diedAt === null)
    .sort(
      (a, b) =>
        Number(b.uid === view.partnerUid) - Number(a.uid === view.partnerUid) ||
        b.hp - a.hp ||
        a.obtainedAt - b.obtainedAt
    )

  const choose = async (uid: string): Promise<void> => {
    if (uid !== view.partnerUid) {
      const r = await act(window.nuggetmon.setPartner(uid))
      if (!r.ok) return
    }
    onClose()
  }

  return (
    <Modal label="Choose a partner" onClose={onClose} className={styles.dialog}>
      <h2 className={styles.title}>Who keeps watch?</h2>
      <p className="muted small">Your partner takes the damage if you wander off.</p>
      <ul className={cx(styles.list, 'scroll')}>
        {living.map((mon, i) => {
          const current = mon.uid === view.partnerUid
          return (
            <li key={mon.uid}>
              <button
                className={cx(styles.option, current && styles.current)}
                onClick={() => void choose(mon.uid)}
                aria-current={current ? 'true' : undefined}
                autoFocus={i === 0}
                data-testid="partner-option"
              >
                <MonPortrait
                  speciesId={mon.speciesId}
                  size={52}
                  mood={current ? 'happy' : 'idle'}
                />
                <span className={styles.info}>
                  <strong>{monName(mon)}</strong>
                  {mon.nickname && (
                    <span className="muted small">{speciesName(mon.speciesId)}</span>
                  )}
                  <HpBar hp={mon.hp} maxHp={mon.maxHp} size="sm" />
                </span>
                {current && <span className={styles.badge}>Partner</span>}
              </button>
            </li>
          )
        })}
      </ul>
    </Modal>
  )
}
