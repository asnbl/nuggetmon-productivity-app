import { useEffect, useRef, type CSSProperties, type Ref } from 'react'
import type { Rarity } from '@shared/types'
import { UI } from '../lib/assets'
import { CAPSULE_FALL_MS, CAPSULE_HOP_MS, STAGING } from '../lib/capsuleStaging'
import { cx } from '../lib/game'
import { CapsuleArt } from './CapsuleArt'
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

/** The capsule machine art: ×1 and ×N pull buttons on its base, shake → drop → open animation. */
export function CapsuleMachine({
  phase,
  rarity,
  canPull,
  manyCount,
  canPullMany,
  onPull,
  onPullMany,
  onSkip,
  onOpen,
  pullRef,
  children
}: {
  phase: MachinePhase
  /** The rarest capsule in this pull, which sets how big the show is. */
  rarity: Rarity | null
  canPull: boolean
  /** How many capsules the second button opens (up to the multi-pull cap). */
  manyCount: number
  canPullMany: boolean
  onPull: () => void
  onPullMany: () => void
  onSkip: () => void
  onOpen: () => void
  pullRef?: Ref<HTMLButtonElement>
  /** Shown in the tray under the machine while it's idle: the price and the other ways to pull. */
  children?: React.ReactNode
}): React.JSX.Element {
  const capsuleRef = useRef<HTMLButtonElement>(null)
  const showCapsule = (phase === 'dropped' || phase === 'opening') && rarity

  // The capsule is the only thing to do next, so it takes focus.
  useEffect(() => {
    if (phase === 'dropped') capsuleRef.current?.focus({ preventScroll: true })
  }, [phase])

  const staging = {
    '--fall-ms': `${CAPSULE_FALL_MS}ms`,
    '--hop-ms': `${CAPSULE_HOP_MS}ms`,
    ...(rarity && {
      '--shakes': STAGING[rarity].shakes,
      '--shake': STAGING[rarity].pixels,
      '--open-ms': `${STAGING[rarity].openMs}ms`
    })
  } as CSSProperties

  return (
    <div
      className={cx(styles.stage, rarity && `rarity-${rarity}`)}
      data-rarity={rarity ?? undefined}
      style={staging}
    >
      <div className={cx(styles.machine, phase === 'shaking' && styles.shaking)}>
        <img src={UI.machine} alt="Capsule machine" draggable={false} />
        <button
          ref={pullRef}
          className={styles.pullButton}
          onClick={onPull}
          disabled={!canPull}
          aria-label="Pull 1 capsule"
          data-testid="pull-button"
        >
          <PixelSprite rows={BUTTON} classes={BUTTON_CLASSES} className={styles.buttonArt} />
          <span className={styles.pullLabel}>×1</span>
        </button>
        {/* Gold like the nuggets it spends, so the two never read as the same button. */}
        <button
          className={cx(styles.pullButton, styles.pullMany)}
          onClick={onPullMany}
          disabled={!canPullMany}
          aria-label={`Pull ${manyCount} capsules`}
          data-testid="pull-many"
        >
          <PixelSprite rows={BUTTON} classes={BUTTON_CLASSES} className={styles.buttonArt} />
          <span className={styles.pullLabel}>×{manyCount}</span>
        </button>
      </div>

      {phase === 'shaking' && (
        // Impatient? Clicking anywhere on the machine skips straight to what came out.
        <button
          className={styles.skipLayer}
          onClick={onSkip}
          aria-label="Skip to the reveal"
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
        {(phase === 'shaking' || phase === 'dropped') && (
          // Beside the chute, where the capsule lands. The first line holds its place while the
          // machine shakes, so nothing jumps when it appears.
          <div className={styles.cue}>
            <span className={cx(styles.hint, phase === 'dropped' && styles.hintShown)}>
              Click the capsule to open it!
            </span>
            <span className={styles.skipKey} data-testid="skip-hint">
              Press <kbd>Space</kbd> to skip
            </span>
          </div>
        )}
        {phase === 'idle' && children && <div className={styles.trayNote}>{children}</div>}
      </div>
    </div>
  )
}
