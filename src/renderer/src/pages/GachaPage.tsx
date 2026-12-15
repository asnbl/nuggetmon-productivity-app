import { useEffect, useState } from 'react'
import { BALANCE } from '@shared/balance'
import { RARITY_LABEL, RARITY_ORDER, ROSTER, speciesOfRarity } from '@shared/roster'
import type { GameView, PullResult } from '@shared/types'
import { CapsuleMachine, type MachinePhase } from '../components/CapsuleMachine'
import { Coins } from '../components/Coins'
import { Modal } from '../components/Modal'
import { MonPortrait } from '../components/MonPortrait'
import { cx, rarityOf, speciesName } from '../lib/game'
import { act } from '../lib/toast'
import styles from './GachaPage.module.css'

const SHAKE_MS = 900
const OPEN_MS = 450

export function GachaPage({ view }: { view: GameView }): React.JSX.Element {
  const [phase, setPhase] = useState<MachinePhase>('idle')
  const [result, setResult] = useState<PullResult | null>(null)

  // Advance the animation phases on a timer.
  useEffect(() => {
    if (phase !== 'shaking' && phase !== 'opening') return
    const timer = setTimeout(
      () => setPhase(phase === 'shaking' ? 'dropped' : 'revealed'),
      phase === 'shaking' ? SHAKE_MS : OPEN_MS
    )
    return () => clearTimeout(timer)
  }, [phase])

  const canAfford = view.nuggets >= BALANCE.pullCost
  const shortBy = Math.max(0, BALANCE.pullCost - view.nuggets)
  const minutesNeeded = Math.ceil((shortBy * BALANCE.secondsPerNugget) / 60)
  const busy = phase !== 'idle'

  /** `again` skips the busy check: it's called from the reveal while phase is still "revealed". */
  const pull = async (again = false): Promise<void> => {
    if (busy && !again) return
    const r = await act(window.nuggetmon.pull())
    if (!r.ok) return
    setResult(r.value)
    setPhase('shaking')
  }

  const close = (): void => {
    setPhase('idle')
    setResult(null)
  }

  const weightTotal = RARITY_ORDER.reduce((sum, r) => sum + BALANCE.rarityWeights[r], 0)
  const discovered = new Set(view.discovered)

  return (
    <div className={styles.page}>
      <section className={styles.machineCol}>
        <CapsuleMachine
          phase={phase}
          rarity={result ? rarityOf(result.mon.speciesId) : null}
          cost={BALANCE.pullCost}
          canPull={canAfford && !busy}
          onPull={() => void pull()}
          onOpen={() => setPhase('opening')}
        />
        {!canAfford && !busy && (
          <p className={styles.need}>
            You need <Coins amount={shortBy} size="sm" /> more. That&apos;s about {minutesNeeded}{' '}
            focused minute{minutesNeeded === 1 ? '' : 's'}.
          </p>
        )}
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
            {RARITY_ORDER.map((rarity) => {
              const pool = speciesOfRarity(rarity)
              const found = pool.filter((s) => discovered.has(s.id)).length
              return (
                <tr key={rarity} className={`rarity-${rarity}`}>
                  <td>
                    <span className={styles.dot} />
                    {RARITY_LABEL[rarity]}
                  </td>
                  <td className={styles.num}>
                    {Math.round((BALANCE.rarityWeights[rarity] / weightTotal) * 100)}%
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
            <strong>
              {view.discovered.length}/{ROSTER.length}
            </strong>
          </div>
          <div className={styles.dexTrack}>
            <div
              className={styles.dexFill}
              style={{ width: `${(view.discovered.length / ROSTER.length) * 100}%` }}
            />
          </div>
        </div>
      </aside>

      {phase === 'revealed' && result && (
        <Reveal
          result={result}
          view={view}
          onClose={close}
          onAgain={() => {
            close()
            void pull(true)
          }}
        />
      )}
    </div>
  )
}

function Reveal({
  result,
  view,
  onClose,
  onAgain
}: {
  result: PullResult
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
    <Modal label="New Nuggetmon" onClose={onClose} className={styles.reveal} testId="reveal">
      <div className={cx(styles.rays, `rarity-${rarity}`)} aria-hidden="true" />
      <div className={styles.revealBody}>
        <span className={cx('chip', styles.rarityChip, `rarity-${rarity}`)}>
          {RARITY_LABEL[rarity]}
        </span>
        <div className={styles.revealPortrait}>
          <MonPortrait speciesId={mon.speciesId} size={200} mood="happy" />
          {isNew && <span className={styles.newBadge}>NEW!</span>}
        </div>
        <h2 className={styles.revealName} data-testid="reveal-name">
          {speciesName(mon.speciesId)}
        </h2>
        <p className="muted">
          {isNew
            ? 'A brand new entry in your Nuggetdex!'
            : 'Another one! It joins your team as a separate friend.'}
        </p>
        <div className={styles.revealActions}>
          {!isPartner && (
            <button
              className="btn btn-primary"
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
      </div>
    </Modal>
  )
}
