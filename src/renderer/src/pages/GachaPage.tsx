import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { BALANCE } from '@shared/balance'
import { findMon, monName } from '@shared/mons'
import { RARITY_LABEL, RARITY_ORDER, ROSTER, speciesOfRarity } from '@shared/roster'
import type { GameView, PullResult, Rarity } from '@shared/types'
import { CapsuleMachine, type MachinePhase } from '../components/CapsuleMachine'
import { Blocks } from '../components/Blocks'
import { Coins } from '../components/Coins'
import { Modal } from '../components/Modal'
import { MonPortrait } from '../components/MonPortrait'
import { MonDetails } from '../components/MonDetails'
import { NicknamePrompt } from '../components/NicknamePrompt'
import { raysImage } from '../lib/assets'
import { PARTNER_LOCKED, cx, rarityOf, speciesName } from '../lib/game'
import { stageTimes } from '../lib/capsuleStaging'
import {
  playCapsuleMachine,
  playCapsuleOpen,
  preloadCapsuleSounds,
  stopCapsuleMachine
} from '../lib/sound'
import { act } from '../lib/toast'
import { useNickname } from '../lib/useNickname'
import { useReducedMotion } from '../lib/useMediaQuery'
import styles from './GachaPage.module.css'

/** One press of ×1 (or ×N): what came out, and the Nuggetdex as it was before. */
interface Batch {
  results: PullResult[]
  dexBefore: number
  /** When the capsule hits the tray, in ms from the start of the shake. */
  landMs: number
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

export function GachaPage({
  view,
  onCutscene
}: {
  view: GameView
  /** Told when the pull's show starts and ends, so the rest of the app can wait for it. */
  onCutscene?: (running: boolean) => void
}): React.JSX.Element {
  const [phase, setPhase] = useState<MachinePhase>('idle')
  const [batch, setBatch] = useState<Batch | null>(null)
  // The Nuggetdex as it was when PULL was pressed. Main pushes the new state straight away;
  // showing it before the capsule opens would give away whether it holds a new species.
  const [frozenDex, setFrozenDex] = useState<string[] | null>(null)
  const pullRef = useRef<HTMLButtonElement>(null)
  const machineRef = useRef<HTMLElement>(null)
  const reduceMotion = useReducedMotion()

  const rarity = batch ? bestRarity(batch.results) : null
  // The show counts from the moment PULL is pressed: switching pages while the pull is still
  // on its way would add a Nuggetmon without ever showing it.
  const cutscene =
    phase === 'shaking' ||
    phase === 'dropped' ||
    phase === 'opening' ||
    (phase === 'idle' && frozenDex !== null)
  // When the dropped capsule finished falling into the tray. Opening it mid-fall would cut the
  // machine off just before its clunk.
  const landedAt = useRef(0)
  const queuedOpen = useRef<ReturnType<typeof setTimeout> | null>(null)
  const phaseNow = useRef(phase)
  useEffect(() => {
    phaseNow.current = phase
  }, [phase])
  useEffect(
    () => () => {
      if (queuedOpen.current) clearTimeout(queuedOpen.current)
    },
    []
  )

  useEffect(preloadCapsuleSounds, [])

  // The machine starts up with the shake, lined up so its clunk lands with the capsule. Started
  // here rather than in start() so it shares a moment with the shake's timer below. It stops
  // with the batch, or if the page goes away mid-show.
  useEffect(() => {
    if (!batch) return
    playCapsuleMachine(batch.landMs)
    return stopCapsuleMachine
  }, [batch])

  // Advance the animation phases on a timer.
  useEffect(() => {
    if (!rarity || (phase !== 'shaking' && phase !== 'opening')) return
    const times = stageTimes(rarity, reduceMotion)
    const timer = setTimeout(
      () => setPhase(phase === 'shaking' ? 'dropped' : 'revealed'),
      phase === 'shaking' ? times.shakeMs : times.openMs
    )
    return () => clearTimeout(timer)
  }, [phase, rarity, reduceMotion])

  useEffect(() => {
    if (phase !== 'dropped' || !rarity) return
    const times = stageTimes(rarity, reduceMotion)
    landedAt.current = performance.now() + (times.landMs - times.shakeMs)
  }, [phase, rarity, reduceMotion])

  useEffect(() => onCutscene?.(cutscene), [cutscene, onCutscene])
  useEffect(() => () => onCutscene?.(false), [onCutscene])

  const affordable = Math.floor(view.nuggets / BALANCE.pullCost)
  const multiCount = Math.min(BALANCE.maxMultiPull, affordable)
  const shortBy = Math.max(0, BALANCE.pullCost - view.nuggets)
  const minutesNeeded = Math.ceil(
    (Math.ceil(shortBy / BALANCE.nuggetsPerDrop) * BALANCE.secondsPerDrop) / 60
  )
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
    const results = Array.isArray(r.value) ? r.value : [r.value]
    const { landMs } = stageTimes(bestRarity(results), reduceMotion)
    setBatch({ results, dexBefore, landMs })
    setPhase('shaking')
  }

  /** Clicking the capsule: the machine stops, and the capsule bursts open with a pop. */
  const open = (): void => {
    if (phase !== 'dropped' || queuedOpen.current) return
    const burst = (): void => {
      stopCapsuleMachine()
      playCapsuleOpen()
      setPhase('opening')
    }
    const wait = landedAt.current - performance.now()
    if (wait <= 0) return burst()
    // Clicked mid-fall: it opens the moment it lands, after the clunk.
    queuedOpen.current = setTimeout(() => {
      queuedOpen.current = null
      if (phaseNow.current === 'dropped') burst()
    }, wait)
  }

  /** Straight to who came out: no more shaking, no burst, just the pop of the capsule opening. */
  const skip = (): void => {
    if (phase !== 'shaking' && phase !== 'dropped') return
    stopCapsuleMachine()
    playCapsuleOpen()
    setPhase('revealed')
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

  // Space pulls. During the show, Space or Enter skips to the reveal, wherever focus is on the
  // machine (the capsule included). A control elsewhere that's still live, like the sound panel,
  // keeps its own keys.
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== ' ' && e.key !== 'Enter') return
      if (e.repeat || e.ctrlKey || e.altKey || e.metaKey) return
      const onMachine = e.target instanceof Node && !!machineRef.current?.contains(e.target)
      if (ownsKeys(e.target) && !(cutscene && onMachine)) return
      if (phase === 'shaking' || phase === 'dropped') skip()
      // The burst already popped; Space cuts its last moments short.
      else if (phase === 'opening') setPhase('revealed')
      else if (phase === 'idle' && e.key === ' ' && affordable > 0 && frozenDex === null) {
        void start(1)
      } else return
      // Also stops the focused capsule from clicking itself open behind the reveal.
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
      <section className={styles.machineCol} ref={machineRef}>
        <CapsuleMachine
          phase={phase}
          rarity={rarity}
          canPull={affordable > 0 && idle}
          manyCount={multiCount >= 2 ? multiCount : BALANCE.maxMultiPull}
          canPullMany={multiCount >= 2 && idle}
          onPull={() => void start(1)}
          onPullMany={() => void start(multiCount)}
          onSkip={skip}
          onOpen={open}
          pullRef={pullRef}
        >
          {idle && (
            <>
              <div className={styles.offer}>
                <span className={cx(styles.price, shortBy > 0 && styles.priceShort)}>
                  <Coins amount={BALANCE.pullCost} size="md" />
                  <span data-testid="pull-price-note">
                    {shortBy > 0 ? `Need ${shortBy} more` : 'per pull'}
                  </span>
                </span>
              </div>
              {shortBy > 0 ? (
                <p className={styles.need}>
                  That&apos;s about {minutesNeeded} focused minute{minutesNeeded === 1 ? '' : 's'}.
                  Finish a session to earn nuggets.
                </p>
              ) : (
                <p className={styles.keys}>
                  Press <kbd>Space</kbd> to pull
                </p>
              )}
            </>
          )}
        </CapsuleMachine>
      </section>

      {/* Stays out of reach while a capsule comes out: the show is the only thing on. */}
      <aside className={cx('card', styles.side, cutscene && styles.waiting)} inert={cutscene}>
        <div className={styles.group}>
          <h2>Capsule machine</h2>
          <p className="muted">
            Every capsule holds one Nuggetmon. Duplicates are welcome: each one is a separate friend
            with its own HP, so a spare can step in if your partner falls.
          </p>
        </div>

        <div className={styles.group}>
          <h3>Odds</h3>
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
        </div>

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
            view={view}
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
  const nickname = useNickname(mon)

  // Every way out saves a name that was typed but not saved, rather than dropping it.
  const leave = async (then: () => void): Promise<void> => {
    if (await nickname.flush()) then()
  }

  const makePartner = async (): Promise<void> => {
    if (!(await nickname.flush())) return
    const r = await act(window.nuggetmon.setPartner(mon.uid))
    if (r.ok) onClose()
  }

  return (
    <Modal
      label={`${speciesName(mon.speciesId)}, ${RARITY_LABEL[rarity]}${isNew ? ', new to your Nuggetdex' : ''}`}
      onClose={() => void leave(onClose)}
      className={styles.reveal}
      testId="reveal"
    >
      <Rays rarity={rarity} />
      <div className={styles.revealBody}>
        <span className={cx('chip chip-rarity', styles.rarityChip, `rarity-${rarity}`)}>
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
        <NicknamePrompt nickname={nickname} />
        {/* Done is the main way out; the rest are the side roads. Nothing takes focus, so the
            Space or Enter that skipped the show can't close the reveal before it's seen. */}
        <div className={styles.revealActions}>
          {!isPartner && (
            <button
              className="btn"
              onClick={() => void makePartner()}
              disabled={!!view.session || nickname.busy}
              title={view.session ? PARTNER_LOCKED : undefined}
            >
              Make partner
            </button>
          )}
          <button
            className="btn"
            onClick={() => void leave(onAgain)}
            disabled={view.nuggets < BALANCE.pullCost || nickname.busy}
          >
            Pull again
          </button>
          <button
            className="btn btn-primary"
            onClick={() => void leave(onClose)}
            disabled={nickname.busy}
            data-testid="reveal-close"
          >
            Done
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
  view,
  onClose,
  onAgain
}: {
  batch: Batch
  view: GameView
  onClose: () => void
  onAgain: () => void
}): React.JSX.Element {
  const { results, dexBefore } = batch
  const rarity = bestRarity(results)
  const best = bestPullIndex(results)
  const gained = results.filter((r) => r.isNew).length
  const nuggets = view.nuggets
  // Each catch opens its details card on top, to be named or made partner right here instead
  // of hunting for it in the collection afterwards. By uid, so the card follows the live save.
  const [openUid, setOpenUid] = useState<string | null>(null)
  const openMon = findMon(view, openUid)

  return (
    <>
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
              // The live copy, so a nickname given in the details card shows up here at once.
              const live = findMon(view, mon.uid)
              const name = live ? monName(live) : speciesName(mon.speciesId)
              return (
                <li
                  key={mon.uid}
                  className={styles.pullItem}
                  style={{ animationDelay: `${i * 70}ms` }}
                  data-testid="reveal-item"
                >
                  <button
                    className={cx(styles.pullCell, `rarity-${r}`, i === best && styles.bestCell)}
                    onClick={() => setOpenUid(mon.uid)}
                    disabled={!live}
                    aria-haspopup="dialog"
                    aria-label={`${name}, ${RARITY_LABEL[r]}${isNew ? ', new' : ''}${
                      i === best ? ', best pull' : ''
                    }`}
                  >
                    {i === best && (
                      <span className={styles.bestLabel} aria-hidden="true">
                        Best pull
                      </span>
                    )}
                    <span className={styles.cellPortrait}>
                      <MonPortrait speciesId={mon.speciesId} size={76} mood="happy" decorative />
                      {isNew && (
                        <span className={styles.newBadgeSmall} aria-hidden="true">
                          NEW
                        </span>
                      )}
                    </span>
                    <strong className={styles.cellName}>{name}</strong>
                    <span className={cx('chip chip-rarity', styles.cellChip)} aria-hidden="true">
                      {RARITY_LABEL[r]}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
          <p className="muted small">Pick one to give it a nickname or make it your partner.</p>
          <div className={styles.revealActions}>
            <button
              className="btn"
              onClick={onAgain}
              disabled={nuggets < results.length * BALANCE.pullCost}
            >
              Pull ×{results.length} again
            </button>
            <button className="btn btn-primary" onClick={onClose} data-testid="reveal-close">
              Done
            </button>
          </div>
          <ShortNote
            nuggets={nuggets}
            cost={results.length * BALANCE.pullCost}
            what={`pull ×${results.length} again`}
          />
        </div>
      </Modal>
      {/* A sibling, not a child: the reveal's own box mustn't clip or move it. */}
      {openMon && <MonDetails mon={openMon} view={view} onClose={() => setOpenUid(null)} />}
    </>
  )
}
