import { healthiestFirst, isAlive, monName } from '@shared/mons'
import type { GameView } from '@shared/types'
import { cx, giveUpIsFatal, joinedLine, speciesName } from '../lib/game'
import { act } from '../lib/toast'
import { HpBar } from './HpBar'
import { HeartIcon } from './Icons'
import { LevelBadge } from './LevelBadge'
import { Modal } from './Modal'
import { MonPortrait } from './MonPortrait'
import { BonusStatus } from './PartnerBonus'
import styles from './PartnerPicker.module.css'

/**
 * Pick who keeps watch next, without leaving the Focus page. Favourites come right after the
 * current partner, since they're the ones you'd reach for.
 */
export function PartnerPicker({
  view,
  onClose
}: {
  view: GameView
  onClose: () => void
}): React.JSX.Element {
  const living = view.mons
    .filter(isAlive)
    .sort(
      (a, b) =>
        Number(b.uid === view.partnerUid) - Number(a.uid === view.partnerUid) ||
        Number(b.favorite) - Number(a.favorite) ||
        healthiestFirst(a, b)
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
      <p className="muted small">
        Your partner takes the damage if you wander off. Each one pays a bonus once a day.
      </p>
      <ul className={cx(styles.list, 'scroll')}>
        {living.map((mon, i) => {
          const current = mon.uid === view.partnerUid
          const fragile = giveUpIsFatal(mon.hp)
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
                  mood={fragile ? 'worried' : current ? 'happy' : 'idle'}
                />
                <span className={styles.info}>
                  <span className={styles.nameRow}>
                    <strong>{monName(mon)}</strong>
                    <LevelBadge level={mon.level} />
                    {mon.favorite && (
                      <span className={styles.favorite} title="Favourite">
                        <HeartIcon filled />
                        <span className="sr-only">Favourite</span>
                      </span>
                    )}
                    {fragile && <span className={styles.fragile}>Fragile</span>}
                    <BonusStatus mon={mon} />
                  </span>
                  {mon.nickname && (
                    <span className="muted small">{speciesName(mon.speciesId)}</span>
                  )}
                  <HpBar name={monName(mon)} hp={mon.hp} maxHp={mon.maxHp} size="sm" />
                  {/* Tells two of the same species apart. */}
                  <span className="muted small">{joinedLine(mon)}</span>
                </span>
                {current && <span className={styles.badge}>Partner</span>}
              </button>
            </li>
          )
        })}
      </ul>
      <button className={cx('btn btn-quiet', styles.cancel)} onClick={onClose}>
        Cancel
      </button>
    </Modal>
  )
}
