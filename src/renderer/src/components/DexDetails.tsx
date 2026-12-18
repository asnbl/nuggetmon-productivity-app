import { isAlive } from '@shared/mons'
import { RARITY_LABEL, ROSTER } from '@shared/roster'
import type { GameView } from '@shared/types'
import { formatCount } from '@shared/util'
import { cx, formatDay } from '../lib/game'
import { Modal } from './Modal'
import { MonPortrait } from './MonPortrait'
import styles from './DexDetails.module.css'

/**
 * One Nuggetdex entry, opened from a discovered cell: the art up close, when it was first
 * registered and how many have come and gone. About the species, not any one Nuggetmon.
 */
export function DexDetails({
  speciesId,
  view,
  onClose
}: {
  speciesId: string
  view: GameView
  onClose: () => void
}): React.JSX.Element | null {
  const index = ROSTER.findIndex((s) => s.id === speciesId)
  const species = ROSTER[index]
  if (!species) return null
  const mine = view.mons.filter((m) => m.speciesId === speciesId)
  const alive = mine.filter(isAlive).length
  const fallen = mine.length - alive
  // Never below what's still around, in case an old save undercounts.
  const caught = Math.max(view.caught[speciesId] ?? 0, mine.length, 1)
  // Species found before dates were kept have none; they just go without the line.
  const registered = view.discoveredAt[speciesId]

  return (
    <Modal label={species.name} onClose={onClose} className={styles.dialog} testId="dex-details">
      <MonPortrait speciesId={speciesId} size={240} mood="idle" decorative />

      <div className={styles.info}>
        <div className={styles.top}>
          <span className={styles.dexNumber} data-testid="dex-details-number">
            #{String(index + 1).padStart(3, '0')}
          </span>
          <span className={cx('chip chip-rarity', `rarity-${species.rarity}`)}>
            {RARITY_LABEL[species.rarity]}
          </span>
        </div>
        <h2 className={styles.name}>{species.name}</h2>
        {registered !== undefined && (
          <p className={styles.registered} data-testid="dex-details-registered">
            Registered{' '}
            <time dateTime={new Date(registered).toISOString()}>{formatDay(registered)}</time>
          </p>
        )}

        <dl className={styles.counts}>
          <Count label="Caught" value={caught} testId="dex-details-caught" />
          <Count label="With you" value={alive} testId="dex-details-owned" />
          {fallen > 0 && <Count label="Fallen" value={fallen} testId="dex-details-fallen" />}
        </dl>

        <button className={cx('btn', styles.close)} onClick={onClose} autoFocus>
          Close
        </button>
      </div>
    </Modal>
  )
}

function Count({
  label,
  value,
  testId
}: {
  label: string
  value: number
  testId: string
}): React.JSX.Element {
  return (
    // dt first so screen readers say the label before the number; CSS flips them.
    <div className={styles.count}>
      <dt>{label}</dt>
      <dd data-testid={testId}>{formatCount(value)}</dd>
    </div>
  )
}
