import { useId, type CSSProperties, type ReactNode } from 'react'
import { BALANCE } from '@shared/balance'
import { findMon, levelProgress } from '@shared/mons'
import type { GameView, OwnedMon, SessionResult } from '@shared/types'
import { formatClock } from '@shared/util'
import { cx, epitaph, formatDay, levelLabel } from '../lib/game'
import { act } from '../lib/toast'
import { useCountUp } from '../lib/useCountUp'
import { useTinyWindow } from '../lib/useMediaQuery'
import { Coins } from './Coins'
import { HpBar } from './HpBar'
import { Modal } from './Modal'
import { MonPortrait } from './MonPortrait'
import styles from './ResultModal.module.css'

/** Where a result can send the player next. */
export type ResultDestination = 'capsules' | 'memorial'

/** The payout starts counting once the modal has popped in, and takes this long. */
const COUNT_DELAY_MS = 250
const COUNT_MS = 800

/**
 * Shown after every session ends: the payout, or exactly what was lost. A result is shown
 * once and then gone, so a stray click on the backdrop never closes it; Escape still does,
 * since that's as deliberate as pressing the focused button.
 */
export function ResultModal({
  result,
  view,
  onOpen
}: {
  result: SessionResult
  view: GameView
  onOpen: (destination: ResultDestination) => void
}): React.JSX.Element {
  const dismiss = (): void => void act(window.nuggetmon.dismissResult())
  const go = (destination: ResultDestination): void => {
    dismiss()
    onOpen(destination)
  }

  if (result.outcome === 'completed') {
    return <Completed result={result} view={view} dismiss={dismiss} go={go} />
  }
  if (result.died) return <Fallen result={result} view={view} dismiss={dismiss} go={go} />
  return <Abandoned result={result} dismiss={dismiss} />
}

type Props = {
  result: SessionResult
  dismiss: () => void
  go: (destination: ResultDestination) => void
}

function Completed({ result, view, dismiss, go }: Props & { view: GameView }): React.JSX.Element {
  const pullsReady = Math.floor(view.nuggets / BALANCE.pullCost)
  const toNextPull = BALANCE.pullCost - (view.nuggets % BALANCE.pullCost)
  const name = result.partner.name
  const mon = findMon(view, result.partner.uid)
  const tiny = useTinyWindow()
  const earned = useCountUp(result.nuggetsEarned, COUNT_MS, COUNT_DELAY_MS)
  const ids = useId()

  return (
    <Modal
      label="Session complete"
      onClose={dismiss}
      testId="result-modal"
      className={styles.wide}
      describedBy={`${ids}-earned ${ids}-ledger`}
      dismissOnBackdrop={false}
    >
      <div className={styles.hero}>
        <Burst />
        <MonPortrait
          speciesId={result.partner.speciesId}
          size={tiny ? 96 : 120}
          mood="happy"
          decorative
        />
      </div>
      <p className={styles.speech}>
        <span className={styles.speaker}>{name}</span>
        {result.bonus > 0
          ? 'We did it, and you never looked away once!'
          : `We did it! ${formatClock(result.focusedSeconds)} of real focus.`}
      </p>
      <h2 className={styles.title}>Session complete!</h2>
      <div
        className={cx(styles.earned, earned.done && styles.earnedDone)}
        style={{ '--digits': `+${result.nuggetsEarned}`.length } as CSSProperties}
      >
        <span aria-hidden="true">
          <Coins
            amount={`+${earned.value}`}
            size="lg"
            className={styles.bigCoins}
            testId="result-earned"
          />
        </span>
        <span className="sr-only" id={`${ids}-earned`}>
          You earned {result.nuggetsEarned} nuggets.
        </span>
      </div>

      <div className={styles.ledger} id={`${ids}-ledger`}>
        <section className={styles.column}>
          {/* Not "Nuggets": beside a partner called Nugget, the two heads read as one word. */}
          <h3 className={styles.columnHead}>Earned</h3>
          <dl className={styles.rows}>
            <Row label={`${formatClock(result.focusedSeconds)} of focus`}>+{result.stake}</Row>
            {result.bonus > 0 && <Row label="Perfect focus">+{result.bonus}</Row>}
            {result.warned && (
              <Row label="Bonus lost: you got a warning" tone="missed">
                +0
              </Row>
            )}
            {result.partnerBonus > 0 && (
              <Row label={`${name}'s daily bonus (${levelLabel(result.levelBefore)})`}>
                +{result.partnerBonus}
              </Row>
            )}
            {result.partnerBonusMissed === 'cooldown' && (
              <Row label="Partner bonus on cooldown" tone="missed">
                +0
              </Row>
            )}
            {result.partnerBonusMissed === 'too-short' && (
              <Row
                label={`Partner bonus needs ${BALANCE.partnerBonusMinFocusMinutes} min focus`}
                tone="missed"
              >
                +0
              </Row>
            )}
          </dl>
          {pullsReady === 0 && (
            <p className={styles.nextCapsule} data-testid="result-next-capsule">
              {toNextPull} more nuggets to your next capsule
            </p>
          )}
        </section>
        <section className={styles.column}>
          <h3 className={cx(styles.columnHead, styles.clip)}>{name}</h3>
          <dl className={styles.rows} data-testid="result-gains">
            {result.hpLostOffTask > 0 && (
              <Row label="Off task" tone="missed">
                −{result.hpLostOffTask} HP
              </Row>
            )}
            {result.healed > 0 && <Row label="Recovered">+{result.healed} HP</Row>}
            {result.xpGained > 0 && <Row label="Experience">+{result.xpGained} XP</Row>}
          </dl>
          <HpLeft result={result} mon={mon} />
        </section>
        <LevelUp result={result} />
      </div>

      <div className={styles.actions}>
        {pullsReady > 0 && (
          <button
            className="btn btn-primary"
            onClick={() => go('capsules')}
            autoFocus
            data-testid="result-capsules"
          >
            Open capsules ({pullsReady} ready)
          </button>
        )}
        <button
          className={cx('btn', pullsReady > 0 ? 'btn-quiet' : 'btn-primary')}
          onClick={dismiss}
          autoFocus={pullsReady === 0}
          data-testid="result-done"
        >
          Done
        </button>
      </div>
    </Modal>
  )
}

function Abandoned({ result, dismiss }: Omit<Props, 'go'>): React.JSX.Element {
  const interrupted = result.outcome === 'interrupted'
  const tiny = useTinyWindow()
  const ids = useId()
  return (
    <Modal
      label={interrupted ? 'Session interrupted' : 'You gave up'}
      onClose={dismiss}
      testId="result-modal"
      describedBy={`${ids}-body ${ids}-losses`}
      dismissOnBackdrop={false}
    >
      <MonPortrait
        speciesId={result.partner.speciesId}
        size={tiny ? 96 : 120}
        mood="worried"
        decorative
      />
      <p className={styles.speech}>
        <span className={styles.speaker}>{result.partner.name}</span>
        {interrupted
          ? 'We got cut off… Let’s go again?'
          : 'Ouch… That one got away from us. Next time?'}
      </p>
      <h2 className={styles.title}>{interrupted ? 'Session interrupted' : 'You gave up'}</h2>
      <p className="muted" id={`${ids}-body`}>
        {interrupted
          ? 'Nuggetmon closed mid-session (a quit, crash or restart), so it counts as giving up.'
          : `You stopped ${formatClock(result.elapsedSeconds)} in, with ${formatClock(result.plannedSeconds - result.elapsedSeconds)} to go.`}
      </p>
      <Losses result={result} id={`${ids}-losses`} />
      <HpLeft result={result} />
      <div className={styles.actions}>
        <button className="btn btn-primary" onClick={dismiss} autoFocus data-testid="result-done">
          Got it
        </button>
      </div>
    </Modal>
  )
}

/**
 * A death is the moment people remember, so it doesn't look like a payout: a slow fade, the
 * plaque it will have in the Memorial, a last word from the partner and who keeps watch now.
 * There's no HP accounting here; HP means nothing to a partner that's gone.
 */
function Fallen({ result, view, dismiss, go }: Props & { view: GameView }): React.JSX.Element {
  const name = result.partner.name
  const mon = view.mons.find((m) => m.uid === result.partner.uid)
  const successor = result.newPartner
  const sessions = mon?.sessionsCompleted ?? 0
  const together =
    sessions > 0
      ? `We finished ${sessions} session${sessions === 1 ? '' : 's'} together.`
      : 'We never got to finish one together…'
  const ids = useId()

  return (
    <Modal
      label={`${name} has left you`}
      onClose={dismiss}
      testId="result-modal"
      tone="solemn"
      describedBy={`${ids}-rest ${ids}-next`}
      dismissOnBackdrop={false}
    >
      <div className={styles.plaque}>
        <MonPortrait speciesId={result.partner.speciesId} size={104} mood="gone" decorative />
        <strong className={styles.plaqueName}>{name}</strong>
        <p className={styles.epitaph} data-testid="result-epitaph">
          {mon ? epitaph(mon) : 'Ran out of HP'}
        </p>
        {mon?.diedAt != null && <p className={styles.plaqueMeta}>{formatDay(mon.diedAt)}</p>}
      </div>
      <h2 className={cx(styles.title, styles.solemnTitle)}>Gone for good</h2>
      <p className={styles.rest} id={`${ids}-rest`}>
        {name} now rests in the Memorial.
      </p>
      <p className={styles.farewell}>
        “{together} {successor ? 'Look after the next one for me.' : 'Take care of yourself.'}”
      </p>
      <div id={`${ids}-next`}>
        {successor && (
          <div className={styles.successor} data-testid="result-successor">
            <MonPortrait speciesId={successor.speciesId} size={48} decorative />
            <span>
              {successor.wanderedIn
                ? 'A wild Nugget wandered in to keep watch.'
                : `${successor.name} will keep watch now.`}
            </span>
          </div>
        )}
        {result.stake > 0 && (
          <p className={styles.stakeLost}>The {result.stake} nuggets at stake were lost too.</p>
        )}
      </div>
      <div className={styles.actions}>
        <button className="btn" onClick={() => go('memorial')} data-testid="result-memorial">
          Visit the Memorial
        </button>
        <button className="btn" onClick={dismiss} autoFocus data-testid="result-done">
          Say goodbye
        </button>
      </div>
    </Modal>
  )
}

/** One ledger line: what it was for on the left, the amount on the right. */
function Row({
  label,
  tone,
  children
}: {
  label: string
  tone?: 'missed'
  children: ReactNode
}): React.JSX.Element {
  return (
    <div className={cx(styles.row, tone === 'missed' && styles.missed)}>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  )
}

/**
 * Growing up is the reward for sticking together, so it gets a banner of its own across the
 * bottom of the ledger, under the HP bar it just made longer.
 */
function LevelUp({ result }: { result: SessionResult }): React.JSX.Element | null {
  if (result.levelAfter <= result.levelBefore) return null
  const details = [
    `${levelLabel(result.levelBefore)} → ${levelLabel(result.levelAfter)}`,
    `Max HP ${result.maxHp}`
  ]
  if (result.levelUpHealed > 0) details.push(`+${result.levelUpHealed} HP`)
  return (
    <p className={styles.levelUp} data-testid="result-level-up">
      <strong>Level up!</strong> {details.join(' · ')}
    </p>
  )
}

/** Each source of HP loss on its own line, so the numbers add up to what the bar shows. */
function Losses({ result, id }: { result: SessionResult; id: string }): React.JSX.Element | null {
  const penaltyReason =
    result.outcome === 'interrupted' ? 'for closing Nuggetmon mid-session' : 'for giving up'
  const lines = [
    result.hpLostOffTask > 0 && <li key="off">−{result.hpLostOffTask} HP while off task</li>,
    result.giveUpPenalty > 0 && (
      <li key="penalty">
        −{result.giveUpPenalty} HP {penaltyReason}
      </li>
    ),
    result.stake > 0 && <li key="stake">The {result.stake} nuggets at stake were lost</li>
  ].filter(Boolean)
  if (lines.length === 0) return null
  return (
    <ul className={styles.losses} data-testid="result-losses" id={id}>
      {lines}
    </ul>
  )
}

/**
 * The partner's HP after the session, with what changed tinted on the bar. Given the partner,
 * it also shows how far it is into its level, on the label row so it costs no height.
 */
function HpLeft({ result, mon }: { result: SessionResult; mon?: OwnedMon }): React.JSX.Element {
  const progress = mon && levelProgress(mon)
  const hpBefore = result.hpAfter + result.hpLost - result.healed - result.levelUpHealed
  return (
    <div className={styles.hpLeft}>
      <HpBar
        name={result.partner.name}
        hp={result.hpAfter}
        maxHp={result.maxHp}
        from={hpBefore}
        size="sm"
      />
      {mon && progress && (
        <span className={styles.level} data-testid="result-level">
          {levelLabel(mon.level)} ·{' '}
          {progress.maxed ? 'max' : `${progress.xp}/${progress.needed} XP`}
        </span>
      )}
    </div>
  )
}

/**
 * Where each square of the celebration flies to: evenly round the portrait with a little
 * wobble, alternating near and far, in the machine art's capsule colours and nugget gold.
 * The ring is wide and flat, so the squares spread into the room beside the portrait rather
 * than off the top of the dialog.
 */
const BURST = Array.from({ length: 14 }, (_, i) => {
  const angle = (i / 14) * Math.PI * 2 + (i % 3) * 0.17
  const distance = i % 2 ? 92 : 124
  return {
    '--dx': `${Math.round(Math.cos(angle) * distance * 1.2)}px`,
    '--dy': `${Math.round(Math.sin(angle) * distance * 0.6)}px`,
    '--s': `${i % 3 === 0 ? 12 : 8}px`,
    '--c': `var(--burst-${i % 5})`
  } as CSSProperties
})

/** A one-shot burst of pixel squares from behind the portrait. Gone under reduced motion. */
function Burst(): React.JSX.Element {
  return (
    <div className={styles.burst} aria-hidden="true">
      {BURST.map((style, i) => (
        <span key={i} style={style} />
      ))}
    </div>
  )
}
