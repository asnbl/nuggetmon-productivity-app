import { BALANCE } from '@shared/balance'
import type { GameView, SessionResult } from '@shared/types'
import { formatClock } from '@shared/util'
import { act } from '../lib/toast'
import { Coins } from './Coins'
import { HpBar } from './HpBar'
import { Modal } from './Modal'
import { MonPortrait } from './MonPortrait'
import styles from './ResultModal.module.css'

/** Where a result can send the player next. */
export type ResultDestination = 'capsules' | 'memorial'

/** Shown after every session ends: the payout, or exactly what was lost. */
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
  if (result.died) return <Fallen result={result} dismiss={dismiss} go={go} />
  return <Abandoned result={result} dismiss={dismiss} />
}

type Props = {
  result: SessionResult
  dismiss: () => void
  go: (destination: ResultDestination) => void
}

function Completed({ result, view, dismiss, go }: Props & { view: GameView }): React.JSX.Element {
  const startBreak = (kind: 'short' | 'long'): void => void act(window.nuggetmon.startBreak(kind))
  const pullsReady = Math.floor(view.nuggets / BALANCE.pullCost)
  const name = result.partner.name

  return (
    <Modal label="Session complete" onClose={dismiss} testId="result-modal">
      <div className={styles.confetti} aria-hidden="true" />
      <MonPortrait speciesId={result.partner.speciesId} size={130} mood="happy" />
      <p className={styles.speech}>
        <span className={styles.speaker}>{name}</span>
        {result.bonus > 0
          ? 'We did it, and you never looked away once!'
          : `We did it! ${formatClock(result.focusedSeconds)} of real focus.`}
      </p>
      <h2 className={styles.title}>Session complete!</h2>
      <div className={styles.earned}>
        <Coins amount={`+${result.nuggetsEarned}`} size="lg" testId="result-earned" />
      </div>
      <ul className={styles.breakdown}>
        <li>
          {result.stake} nuggets for {formatClock(result.focusedSeconds)} of focused work
        </li>
        {result.bonus > 0 && <li>+{result.bonus} perfect-focus bonus</li>}
        {result.healed > 0 && (
          <li>
            {name} recovered {result.healed} HP
          </li>
        )}
      </ul>
      <HpLeft result={result} />
      <div className={styles.actions}>
        {result.suggestedBreak && (
          <button
            className="btn btn-primary"
            onClick={() => startBreak(result.suggestedBreak!)}
            autoFocus
          >
            Take a{' '}
            {result.suggestedBreak === 'long'
              ? `${view.settings.longBreakMinutes} min long`
              : `${view.settings.shortBreakMinutes} min`}{' '}
            break
          </button>
        )}
        {pullsReady > 0 && (
          <button className="btn" onClick={() => go('capsules')} data-testid="result-capsules">
            Open capsules ({pullsReady} ready)
          </button>
        )}
        <button className="btn" onClick={dismiss} data-testid="result-done">
          Done
        </button>
      </div>
    </Modal>
  )
}

function Abandoned({ result, dismiss }: Omit<Props, 'go'>): React.JSX.Element {
  const interrupted = result.outcome === 'interrupted'
  return (
    <Modal label="Session result" onClose={dismiss} testId="result-modal">
      <MonPortrait speciesId={result.partner.speciesId} size={130} mood="worried" />
      <h2 className={styles.title}>
        {interrupted ? 'Your last session was interrupted' : 'Session abandoned'}
      </h2>
      <p className="muted">
        {interrupted
          ? 'Nuggetmon closed in the middle of a focus session, which counts as giving up.'
          : 'You gave up partway through.'}
      </p>
      <Losses result={result} />
      <HpLeft result={result} />
      <div className={styles.actions}>
        <button className="btn btn-primary" onClick={dismiss} autoFocus data-testid="result-done">
          Got it
        </button>
      </div>
    </Modal>
  )
}

function Fallen({ result, dismiss, go }: Props): React.JSX.Element {
  const name = result.partner.name
  const cause =
    result.outcome === 'failed'
      ? `${name} ran out of HP while you were off task.`
      : result.outcome === 'interrupted'
        ? `Nuggetmon closed mid-session, which counts as giving up, and ${name} didn't have enough HP left to survive it.`
        : `You gave up, and ${name} didn't have enough HP left to survive it.`

  return (
    <Modal
      label={`${name} has left you`}
      onClose={dismiss}
      className={styles.fallen}
      testId="result-modal"
    >
      <MonPortrait speciesId={result.partner.speciesId} size={130} mood="gone" />
      <h2 className={styles.title}>{name} has left you…</h2>
      <p className={styles.gone}>Gone for good. {name} now rests in the Memorial.</p>
      <p className="muted">{cause}</p>
      <Losses result={result} />
      {result.newPartner && (
        <div className={styles.newPartner}>
          <MonPortrait speciesId={result.newPartner.speciesId} size={56} mood="happy" />
          <span>
            {result.newPartner.wanderedIn
              ? 'A new Nugget wandered in to keep you company.'
              : `${result.newPartner.name} is your new partner.`}
          </span>
        </div>
      )}
      <div className={styles.actions}>
        <button className="btn" onClick={() => go('memorial')} data-testid="result-memorial">
          Visit the Memorial
        </button>
        <button className="btn btn-primary" onClick={dismiss} autoFocus data-testid="result-done">
          Okay…
        </button>
      </div>
    </Modal>
  )
}

/** Each source of HP loss on its own line, so the numbers add up to what the bar shows. */
function Losses({ result }: { result: SessionResult }): React.JSX.Element | null {
  const penaltyReason =
    result.outcome === 'interrupted' ? 'for closing Nuggetmon mid-session' : 'for giving up'
  const lines = [
    result.hpLostOffTask > 0 && <li key="off">−{result.hpLostOffTask} HP while off task</li>,
    result.giveUpPenalty > 0 && (
      <li key="penalty">
        −{result.giveUpPenalty} HP {penaltyReason}
      </li>
    ),
    result.stake > 0 && (
      <li key="stake">
        <Coins amount={result.stake} size="sm" /> at stake were lost
      </li>
    )
  ].filter(Boolean)
  if (lines.length === 0) return null
  return (
    <ul className={styles.losses} data-testid="result-losses">
      {lines}
    </ul>
  )
}

function HpLeft({ result }: { result: SessionResult }): React.JSX.Element {
  return (
    <div className={styles.hpLeft}>
      <span className="muted small">{result.partner.name}&apos;s HP now</span>
      <HpBar hp={result.hpAfter} maxHp={result.maxHp} size="sm" />
    </div>
  )
}
