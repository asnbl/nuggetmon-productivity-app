import { useEffect, useRef, type CSSProperties, type Ref } from 'react'
import type { Rarity } from '@shared/types'
import { UI } from '../lib/assets'
import { STAGING } from '../lib/capsuleStaging'
import { cx } from '../lib/game'
import { CapsuleArt } from './CapsuleArt'
import { Coins } from './Coins'
import { PixelSprite } from './PixelSprite'
import styles from './CapsuleMachine.module.css'

export type MachinePhase = 'idle' | 'shaking' | 'dropped' | 'opening' | 'revealed'

/** The big round PULL button, 23×23 pixels, lit from the top left like the machine. */
const BUTTON = [
  '........ooooooo........',
  '......oofffffffoo......',
  '....oofffffffffffoo....',
  '...offffffffffffffso...',
  '..offfllffffffffffsso..',
  '..offllllffffffffffso..',
  '.offfllllffffffffffsso.',
  '.offflllffffffffffffso.',
  'offfffffffffffffffffsso',
  'offfffffffffffffffffsso',
  'offfffffffffffffffffsso',
  'offfffffffffffffffffsso',
  'offfffffffffffffffffsso',
  'offfffffffffffffffffsso',
  'offffffffffffffffffssso',
  '.offfffffffffffffffsso.',
  '.offffffffffffffffssso.',
  '..offfffffffffffffsso..',
  '..ossfffffffffffsssso..',
  '...osssfffffffssssso...',
  '....oosssssssssssoo....',
  '......oosssssssoo......',
  '........ooooooo........'
] as const

const BUTTON_CLASSES = {
  o: styles.buttonOutline,
  f: styles.buttonFace,
  l: styles.buttonLight,
  s: styles.buttonShade
}

/** The burst of light as a capsule opens, 16×16 pixels: a white core inside a capsule-coloured ring. */
const BURST = [
  '.......ll.......',
  '................',
  '..l....cc....l..',
  '.....cccccc.....',
  '....c..ll..c....',
  '...c.llllll.c...',
  '...c.lwwwwl.c...',
  'l.ccllwwwwllcc.l',
  'l.ccllwwwwllcc.l',
  '...c.lwwwwl.c...',
  '...c.llllll.c...',
  '....c..ll..c....',
  '.....cccccc.....',
  '..l....cc....l..',
  '................',
  '.......ll.......'
] as const

const BURST_CLASSES = { w: styles.burstCore, l: styles.burstLight, c: styles.burstRing }

/** The capsule machine art: PULL button on its base, shake → drop → open animation. */
export function CapsuleMachine({
  phase,
  rarity,
  cost,
  canPull,
  shortBy,
  onPull,
  onSkip,
  onOpen,
  pullRef,
  children
}: {
  phase: MachinePhase
  /** The rarest capsule in this pull, which sets how big the show is. */
  rarity: Rarity | null
  cost: number
  canPull: boolean
  /** Nuggets still missing for one pull; 0 when the player can afford it. */
  shortBy: number
  onPull: () => void
  onSkip: () => void
  onOpen: () => void
  pullRef?: Ref<HTMLButtonElement>
  /** Shown in the tray under the PULL button while the machine is idle. */
  children?: React.ReactNode
}): React.JSX.Element {
  const capsuleRef = useRef<HTMLButtonElement>(null)
  const showCapsule = (phase === 'dropped' || phase === 'opening') && rarity

  // The capsule is the only thing to do next, so it takes focus: Space or Enter opens it.
  useEffect(() => {
    if (phase === 'dropped') capsuleRef.current?.focus({ preventScroll: true })
  }, [phase])

  const staging = rarity
    ? ({
        '--shakes': STAGING[rarity].shakes,
        '--shake': STAGING[rarity].pixels,
        '--open-ms': `${STAGING[rarity].openMs}ms`
      } as CSSProperties)
    : undefined

  return (
    <div
      className={cx(styles.stage, rarity && `rarity-${rarity}`)}
      data-rarity={rarity ?? undefined}
      style={staging}
    >
      <div className={cx(styles.machine, phase === 'shaking' && styles.shaking)}>
        <img src={UI.machine} alt="Capsule machine" draggable={false} />
        <div className={styles.controls}>
          <button
            ref={pullRef}
            className={styles.pullButton}
            onClick={onPull}
            disabled={!canPull}
            data-testid="pull-button"
          >
            <PixelSprite rows={BUTTON} classes={BUTTON_CLASSES} className={styles.buttonArt} />
            <span className={styles.pullLabel}>PULL</span>
          </button>
          <span className={cx(styles.price, shortBy > 0 && styles.priceShort)}>
            <Coins amount={cost} size="md" />
            <span data-testid="pull-price-note">
              {shortBy > 0 ? `Need ${shortBy} more` : 'per capsule'}
            </span>
          </span>
        </div>
      </div>

      {phase === 'shaking' && (
        // Impatient? Clicking anywhere on the machine skips straight to the capsule.
        <button
          className={styles.skipLayer}
          onClick={onSkip}
          aria-label="Skip to the capsule"
          data-testid="skip"
        />
      )}

      <div className={styles.tray}>
        {showCapsule && (
          <button
            ref={capsuleRef}
            className={cx(styles.capsule, phase === 'opening' && styles.opening)}
            onClick={onOpen}
            disabled={phase !== 'dropped'}
            aria-label="Open the capsule"
            data-testid="capsule"
          >
            <CapsuleArt />
          </button>
        )}
        {phase === 'opening' && (
          <PixelSprite rows={BURST} classes={BURST_CLASSES} className={styles.flash} />
        )}
        {phase === 'dropped' && <span className={styles.hint}>Click the capsule to open it!</span>}
        {phase === 'idle' && children && <div className={styles.trayNote}>{children}</div>}
      </div>
    </div>
  )
}
