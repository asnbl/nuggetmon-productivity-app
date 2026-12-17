import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { BALANCE } from '@shared/balance'
import { RARITY_LABEL, RARITY_ORDER, ROSTER, speciesOfRarity } from '@shared/roster'
import type { GameView, PullResult, Rarity } from '@shared/types'
import { CapsuleMachine, type MachinePhase } from '../components/CapsuleMachine'
import { Blocks } from '../components/Blocks'
import { Coins } from '../components/Coins'
import { Modal } from '../components/Modal'
import { MonPortrait } from '../components/MonPortrait'
import { raysImage } from '../lib/assets'
import { cx, rarityOf, speciesName } from '../lib/game'
import { STAGING, shakeMs } from '../lib/capsuleStaging'
import { playCapsuleMachine, playCapsuleOpen, stopCapsuleMachine } from '../lib/sound'
import { act } from '../lib/toast'
import { useReducedMotion } from '../lib/useMediaQuery'
import styles from './GachaPage.module.css'

/** One press of PULL (or Pull ×N): what came out, and the Nuggetdex as it was before. */
interface Batch {
  results: PullResult[]
  dexBefore: number
}

/**
 * Keys pressed on a control belong to that control, not to the machine. The tab for the page
 * you're already on is the exception: Space there does nothing, and it's where focus sits right
 * after you click "Capsules".
 */
function ownsKeys(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false
  const control = target.closest(
    'input, textarea, select, a[href], button:not(:disabled), [role="dialog"]'
  )
  return control !== null && control.getAttribute('aria-current') !== 'page'
}

export function GachaPage({ view }: { view: GameView }): React.JSX.Element {
  const [phase, setPhase] = useState<MachinePhase>('idle')
  const [batch, setBatch] = useState<Batch | null>(null)
  // The Nuggetdex as it was when PULL was pressed. Main pushes the new state straight away;
  // showing it before the capsule opens would give away whether it holds a new species.
  const [frozenDex, setFrozenDex] = useState<string[] | null>(null)
  const pullRef = useRef<HTMLButtonElement>(null)
  const reduceMotion = useReducedMotion()

  const rarity = batch ? bestRarity(batch.results) : null

  // Advance the animation phases on a timer. Reduced motion keeps the beats but drops the wait.
  useEffect(() => {
    if (!rarity || (phase !== 'shaking' && phase !== 'opening')) return
    const ms =
      phase === 'shaking'
        ? reduceMotion
          ? 250
          : shakeMs(rarity)
        : reduceMotion
          ? 150
          : STAGING[rarity].openMs
    const timer = setTimeout(() => setPhase(phase === 'shaking' ? 'dropped' : 'revealed'), ms)
    return () => clearTimeout(timer)
  }, [phase, rarity, reduceMotion])

  const affordable = Math.floor(view.nuggets / BALANCE.pullCost)
  const multiCount = Math.min(BALANCE.maxMultiPull, affordable)
  const shortBy = Math.max(0, BALANCE.pullCost - view.nuggets)
  const minutesNeeded = Math.ceil((shortBy * BALANCE.secondsPerNugget) / 60)
  const idle = phase === 'idle' && frozenDex === null

  /** Allowed from the reveal too ("Pull again"), which closes it first. */
  const start = async (count: number): Promise<void> => {
    if (phase !== 'idle' && phase !== 'revealed') return
    setFrozenDex(view.discovered)
    const dexBefore = view.discovered.length
    const r =
      count === 1 ? await act(window.nuggetmon.pull()) : await act(window.nuggetmon.pullMany(count))
    if (!r.ok) {
      setFrozenDex(null)
      return
    }
    setBatch({ results: Array.isArray(r.value) ? r.value : [r.value], dexBefore })
    setPhase('shaking')
  }

  const close = (): void => {
    setPhase('idle')
    setBatch(null)
    setFrozenDex(null)
  }

  const closeAndRefocus = (): void => {
    close()
    // The capsule that had focus is gone; put focus back where the next pull starts.
    requestAnimationFrame(() => pullRef.current?.focus({ preventScroll: true }))
  }

  // The machine whirs as the capsule comes out, then the capsule pops open with a sound
  // however it gets opened (click, Space or Enter).
  useEffect(() => {
    if (phase === 'shaking') playCapsuleMachine()
    if (phase === 'opening') {
      stopCapsuleMachine()
      playCapsuleOpen()
    }
  }, [phase])

  // Space pulls; during the show, Space or Enter skips ahead or opens the capsule.
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== ' ' && e.key !== 'Enter') return
      if (e.repeat || e.ctrlKey || e.altKey || e.metaKey || ownsKeys(e.target)) return
      if (phase === 'shaking') setPhase('dropped')
      else if (phase === 'dropped') setPhase('opening')
      else if (phase === 'idle' && e.key === ' ' && affordable > 0 && frozenDex === null) {
        void start(1)
      } else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const weightTotal = RARITY_ORDER.reduce((sum, r) => sum + BALANCE.rarityWeights[r], 0)
  const dex = phase === 'revealed' ? view.discovered : (frozenDex ?? view.discovered)
  const discovered = new Set(dex)

  return (
    <div className={styles.page}>
      <section className={styles.machineCol}>
        <CapsuleMachine
          phase={phase}
          rarity={rarity}
          cost={BALANCE.pullCost}
          canPull={affordable > 0 && idle}
          shortBy={idle ? shortBy : 0}
          onPull={() => void start(1)}
          onSkip={() => setPhase('dropped')}
          onOpen={() => setPhase('opening')}
          pullRef={pullRef}
        >
          {idle && multiCount >= 2 && (
            <button className="btn" onClick={() => void start(multiCount)} data-testid="pull-many">
              Pull ×{multiCount}
              <Coins amount={multiCount * BALANCE.pullCost} size="sm" />
            </button>
          )}
          {idle && affordable > 0 && (
            <p className={styles.keys}>
              <kbd>Space</kbd> pulls, skips the shake and opens the capsule
            </p>
          )}
          {idle && shortBy > 0 && (
            <p className={styles.need}>
              That&apos;s about {minutesNeeded} focused minute{minutesNeeded === 1 ? '' : 's'}.
              Finish a session to earn nuggets.
            </p>
          )}
        </CapsuleMachine>
      </section>

      <aside className={cx('card', styles.side)}>
        <h2>Capsule machine</h2>
        <p className="muted">
          Every capsule holds one Nuggetmon. Duplicates are welcome: each one is a separate friend
          with its own HP, so a spare can step in if your partner falls.
        </p>

        <h3 className={styles.oddsTitle}>Odds</h3>
        <table className={styles.odds}>
          <tbody>
            {RARITY_ORDER.map((r) => {
              const pool = speciesOfRarity(r)
              const found = pool.filter((s) => discovered.has(s.id)).length
              return (
                <tr key={r} className={`rarity-${r}`}>
                  <td>
                    <span className={styles.dot} />
                    {RARITY_LABEL[r]}
                  </td>
                  <td className={styles.num}>
                    {Math.round((BALANCE.rarityWeights[r] / weightTotal) * 100)}%
                  </td>
                  <td className={cx(styles.num, 'muted')}>
                    {found}/{pool.length} found
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>

        <div className={styles.dex}>
          <div className={styles.dexLabel}>
            <span>Nuggetdex</span>
            <strong data-testid="gacha-dex-count">
              {dex.length}/{ROSTER.length}
            </strong>
          </div>
          <div className={styles.dexTrack}>
            <Blocks count={ROSTER.length} lit={dex.length} on={styles.dexOn} />
          </div>
        </div>
      </aside>

      {phase === 'revealed' &&
        batch &&
        (batch.results.length === 1 ? (
          <Reveal
            result={batch.results[0]}
            dexBefore={batch.dexBefore}
            view={view}
            onClose={closeAndRefocus}
            onAgain={() => {
              close()
              void start(1)
            }}
          />
        ) : (
          <MultiReveal
            batch={batch}
            nuggets={view.nuggets}
            onClose={closeAndRefocus}
            onAgain={() => {
              const count = batch.results.length
              close()
              void start(count)
            }}
          />
        ))}
    </div>
  )
}

const rank = (rarity: Rarity): number => RARITY_ORDER.indexOf(rarity)

function bestRarity(results: PullResult[]): Rarity {
  return results.reduce<Rarity>((best, r) => {
    const rarity = rarityOf(r.mon.speciesId)
    return rank(rarity) > rank(best) ? rarity : best
  }, 'common')
}

/** The pull worth calling out: the rarest, and among equals the first new one. Null if none stand out. */
function bestPullIndex(results: PullResult[]): number | null {
  let best: number | null = null
  let bestScore = 0
  results.forEach((r, i) => {
    const score = rank(rarityOf(r.mon.speciesId)) * 2 + (r.isNew ? 1 : 0)
    if (score > bestScore) {
      best = i
      bestScore = score
    }
  })
  return best
}

/** Pixel rays behind a reveal, in the colour of its rarity. */
function Rays({ rarity }: { rarity: Rarity }): React.JSX.Element {
  return (
    <div
      className={styles.rays}
      data-rarity={rarity}
      style={{ backgroundImage: `url(${raysImage(rarity)})` }}
      aria-hidden="true"
    />
  )
}

function DexTick({ before, gained }: { before: number; gained: number }): React.JSX.Element {
  return (
    <p className={styles.dexTick} data-testid="dex-tick">
      Nuggetdex{' '}
      <span className="muted">
        {before} → <strong>{before + gained}</strong>/{ROSTER.length}
      </span>
    </p>
  )
}

function Reveal({
  result,
  dexBefore,
  view,
  onClose,
  onAgain
}: {
  result: PullResult
  dexBefore: number
  view: GameView
  onClose: () => void
  onAgain: () => void
}): React.JSX.Element {
  const { mon, isNew } = result
  const rarity = rarityOf(mon.speciesId)
  const isPartner = view.partnerUid === mon.uid

  const makePartner = async (): Promise<void> => {
    const r = await act(window.nuggetmon.setPartner(mon.uid))
    if (r.ok) onClose()
  }

  return (
    <Modal
      label={`${speciesName(mon.speciesId)}, ${RARITY_LABEL[rarity]}${isNew ? ', new to your Nuggetdex' : ''}`}
      onClose={onClose}
      className={styles.reveal}
      testId="reveal"
    >
      <Rays rarity={rarity} />
      <div className={styles.revealBody}>
        <span className={cx('chip', styles.rarityChip, `rarity-${rarity}`)}>
          {RARITY_LABEL[rarity]}
        </span>
        <div className={cx(styles.revealPortrait, `rarity-${rarity}`)} data-rarity={rarity}>
          <MonPortrait speciesId={mon.speciesId} size={200} mood="happy" />
          {isNew && <span className={styles.newBadge}>NEW!</span>}
        </div>
        <h2 className={styles.revealName} data-testid="reveal-name">
          {speciesName(mon.speciesId)}
        </h2>
        {isNew ? (
          <DexTick before={dexBefore} gained={1} />
        ) : (
          <p className="muted">Another one! It joins your team as a separate friend.</p>
        )}
        <div className={styles.revealActions}>
          {!isPartner && (
            <button
              className="btn"
              onClick={() => void makePartner()}
              disabled={!!view.session}
              title={view.session ? "You can't switch partners during a session" : undefined}
            >
              Make partner
            </button>
          )}
          <button className="btn" onClick={onAgain} disabled={view.nuggets < BALANCE.pullCost}>
            Pull again
          </button>
          <button className="btn btn-quiet" onClick={onClose} data-testid="reveal-close">
            Close
          </button>
        </div>
        <ShortNote nuggets={view.nuggets} cost={BALANCE.pullCost} what="pull again" />
      </div>
    </Modal>
  )
}

/** Why "Pull again" is disabled, in nuggets. */
function ShortNote({
  nuggets,
  cost,
  what
}: {
  nuggets: number
  cost: number
  what: string
}): React.JSX.Element | null {
  if (nuggets >= cost) return null
  return (
    <p className="muted small" data-testid="pull-again-note">
      You need {cost - nuggets} more nuggets to {what}.
    </p>
  )
}

function MultiReveal({
  batch,
  nuggets,
  onClose,
  onAgain
}: {
  batch: Batch
  nuggets: number
  onClose: () => void
  onAgain: () => void
}): React.JSX.Element {
  const { results, dexBefore } = batch
  const rarity = bestRarity(results)
  const best = bestPullIndex(results)
  const gained = results.filter((r) => r.isNew).length

  return (
    <Modal
      label={`${results.length} capsules opened${
        best === null ? '' : `, best: ${speciesName(results[best].mon.speciesId)}`
      }`}
      onClose={onClose}
      className={styles.multiReveal}
      testId="reveal"
    >
      <Rays rarity={rarity} />
      <div className={styles.revealBody}>
        <h2>{results.length} capsules opened</h2>
        {gained > 0 ? (
          <DexTick before={dexBefore} gained={gained} />
        ) : (
          <p className="muted">No new species this time, but every one is a new friend.</p>
        )}
        <ul
          className={styles.pullGrid}
          style={{ '--cols': Math.min(5, results.length) } as CSSProperties}
        >
          {results.map(({ mon, isNew }, i) => {
            const r = rarityOf(mon.speciesId)
            return (
              <li
                key={mon.uid}
                className={cx(styles.pullCell, `rarity-${r}`, i === best && styles.bestCell)}
                style={{ animationDelay: `${i * 70}ms` }}
                data-testid="reveal-item"
              >
                {i === best && <span className={styles.bestLabel}>Best pull</span>}
                <span className={styles.cellPortrait}>
                  <MonPortrait speciesId={mon.speciesId} size={76} mood="happy" />
                  {isNew && <span className={styles.newBadgeSmall}>NEW</span>}
                </span>
                <strong className={styles.cellName}>{speciesName(mon.speciesId)}</strong>
                <span className={cx('chip', styles.rarityChip, styles.cellChip)}>
                  {RARITY_LABEL[r]}
                </span>
              </li>
            )
          })}
        </ul>
        <div className={styles.revealActions}>
          <button
            className="btn"
            onClick={onAgain}
            disabled={nuggets < results.length * BALANCE.pullCost}
          >
            Pull ×{results.length} again
          </button>
          <button className="btn btn-quiet" onClick={onClose} data-testid="reveal-close">
            Close
          </button>
        </div>
        <ShortNote
          nuggets={nuggets}
          cost={results.length * BALANCE.pullCost}
          what={`pull ×${results.length} again`}
        />
      </div>
    </Modal>
  )
}
