import type { Rarity } from '@shared/types'
import { UI } from '../lib/assets'
import { cx } from '../lib/game'
import { Coins } from './Coins'
import styles from './CapsuleMachine.module.css'

export type MachinePhase = 'idle' | 'shaking' | 'dropped' | 'opening' | 'revealed'

/** The capsule machine art: PULL button on its base, shake → drop → open animation. */
export function CapsuleMachine({
  phase,
  rarity,
  cost,
  canPull,
  onPull,
  onOpen
}: {
  phase: MachinePhase
  rarity: Rarity | null
  cost: number
  canPull: boolean
  onPull: () => void
  onOpen: () => void
}): React.JSX.Element {
  const showCapsule = (phase === 'dropped' || phase === 'opening') && rarity
  return (
    <div className={styles.stage}>
      <div className={cx(styles.machine, phase === 'shaking' && styles.shaking)}>
        <img src={UI.machine} alt="Capsule machine" draggable={false} />
        <div className={styles.controls}>
          <button
            className={styles.pullButton}
            onClick={onPull}
            disabled={!canPull}
            data-testid="pull-button"
          >
            PULL
          </button>
          <span className={styles.price}>
            <Coins amount={cost} size="md" />
            <span>per capsule</span>
          </span>
        </div>
      </div>
      <div className={styles.tray}>
        {showCapsule && (
          <button
            className={cx(
              styles.capsule,
              `rarity-${rarity}`,
              phase === 'opening' && styles.opening
            )}
            onClick={onOpen}
            disabled={phase !== 'dropped'}
            aria-label="Open the capsule"
            data-testid="capsule"
          >
            <span className={styles.top} />
            <span className={styles.bottom} />
            <span className={styles.shine} />
          </button>
        )}
        {phase === 'dropped' && <span className={styles.hint}>Tap the capsule to open it!</span>}
      </div>
    </div>
  )
}
