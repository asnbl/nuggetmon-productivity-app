import { BALANCE } from '@shared/balance'
import type { GameView, SessionResult } from '@shared/types'
import { formatClock } from '@shared/util'
import { epitaph, formatDay } from '../lib/game'
import { act } from '../lib/toast'
import { useTinyWindow } from '../lib/useMediaQuery'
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
  if (result.died) return <Fallen result={result} view={view} dismiss={dismiss} go={go} />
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
  const toNextPull = BALANCE.pullCost - (view.nuggets % BALANCE.pullCost)
  const name = result.partner.name
  const tiny = useTinyWindow()

  return (
    <Modal label="Session complete" onClose={dismiss} testId="result-modal">
      <div className={styles.confetti} aria-hidden="true" />
      <MonPortrait speciesId={result.partner.speciesId} size={tiny ? 110 : 130} mood="happy" />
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
        {result.warned && (
          <li className={styles.missed}>Perfect-focus bonus lost: {name} had to warn you</li>
        )}
        {result.hpLostOffTask > 0 && (
          <li className={styles.missed}>−{result.hpLostOffTask} HP while off task</li>
        )}
        {result.healed > 0 && (
          <li>
            {name} recovered {result.healed} HP
          </li>
        )}
        {pullsReady === 0 && (
          <li data-testid="result-next-capsule">{toNextPull} more nuggets to your next capsule</li>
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
  const tiny = useTinyWindow()
  return (
    <Modal label="Session result" onClose={dismiss} testId="result-modal">
      <MonPortrait speciesId={result.partner.speciesId} size={tiny ? 110 : 130} mood="worried" />
      <p className={styles.speech}>
        <span className={styles.speaker}>{result.partner.name}</span>
        {interrupted
          ? "The app closed on us… Let's try that again."
          : 'Ouch… That one got away from us. Next time?'}
      </p>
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

/**
 * A death is the moment people remember, so it doesn't look like a payout: a slow fade, the
 * plaque it will have in the Memorial, and a last word from the partner.
 */
function Fallen({ result, view, dismiss, go }: Props & { view: GameView }): React.JSX.Element {
  const name = result.partner.name
  const mon = view.mons.find((m) => m.uid === result.partner.uid)
  const sessions = mon?.sessionsCompleted ?? 0
  const together =
    sessions > 0
      ? `We finished ${sessions} session${sessions === 1 ? '' : 's'} together.`
      : 'We never got to finish one together…'
  const others = result.newPartner?.wanderedIn ? 'the new Nugget' : 'the others'

  return (
    <Modal label={`${name} has left you`} onClose={dismiss} testId="result-modal" tone="solemn">
      <div className={styles.plaque}>
        <MonPortrait speciesId={result.partner.speciesId} size={110} mood="gone" />
        <strong className={styles.plaqueName}>{name}</strong>
        <p className={styles.epitaph} data-testid="result-epitaph">
          {mon ? epitaph(mon) : 'Ran out of HP'}
        </p>
        {mon?.diedAt != null && <p className={styles.plaqueMeta}>{formatDay(mon.diedAt)}</p>}
      </div>
      <h2 className={styles.title}>{name} has left you…</h2>
      <p className={styles.gone}>Gone for good. {name} now rests in the Memorial.</p>
      <p className={styles.farewell}>
        “{together} Look after {others} for me.”
      </p>
      <Losses result={result} />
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
      <HpBar name={result.partner.name} hp={result.hpAfter} maxHp={result.maxHp} size="sm" />
    </div>
  )
}
