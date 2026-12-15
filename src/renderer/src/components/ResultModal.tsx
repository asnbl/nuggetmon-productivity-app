import { BALANCE } from '@shared/balance'
import type { GameView, SessionResult } from '@shared/types'
import { formatClock } from '@shared/util'
import { act } from '../lib/toast'
import { Coins } from './Coins'
import { Modal } from './Modal'
import { MonPortrait } from './MonPortrait'
import styles from './ResultModal.module.css'

/** Shown after every session ends: the payout, or what was lost. */
export function ResultModal({
  result,
  view
}: {
  result: SessionResult
  view: GameView
}): React.JSX.Element {
  const dismiss = (): void => void act(window.nuggetmon.dismissResult())
  const startBreak = (kind: 'short' | 'long'): void => void act(window.nuggetmon.startBreak(kind))
  const name = result.partner.name

  return (
    <Modal label="Session result" onClose={dismiss} testId="result-modal">
      {result.outcome === 'completed' ? (
        <>
          <div className={styles.confetti} aria-hidden="true" />
          <MonPortrait speciesId={result.partner.speciesId} size={130} mood="happy" />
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
            <button className="btn" onClick={dismiss} data-testid="result-done">
              Done
            </button>
          </div>
        </>
      ) : (
        <>
          <MonPortrait
            speciesId={result.partner.speciesId}
            size={130}
            mood={result.died ? 'gone' : 'worried'}
          />
          <h2 className={styles.title}>{failureTitle(result)}</h2>
          <p className="muted">{failureBody(result)}</p>
          {result.stake > 0 && (
            <p className={styles.lost}>
              <Coins amount={result.stake} size="sm" /> at stake were lost.
            </p>
          )}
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
            <button
              className="btn btn-primary"
              onClick={dismiss}
              autoFocus
              data-testid="result-done"
            >
              {result.died ? 'Okay…' : 'Got it'}
            </button>
          </div>
        </>
      )}
    </Modal>
  )
}

function failureTitle(result: SessionResult): string {
  if (result.died) return `${result.partner.name} has left you…`
  if (result.outcome === 'interrupted') return 'Your last session was interrupted'
  return 'Session abandoned'
}

function failureBody(result: SessionResult): string {
  const name = result.partner.name
  if (result.outcome === 'failed') {
    return `${name} ran out of HP while you were off task. Fallen Nuggetmon rest in the Memorial.`
  }
  const prefix =
    result.outcome === 'interrupted'
      ? 'Nuggetmon closed in the middle of a focus session, which counts as giving up.'
      : 'You gave up partway through.'
  if (result.died) return `${prefix} ${name} didn't have enough HP left to survive it.`
  if (result.hpLost > 0) return `${prefix} ${name} lost ${result.hpLost} HP.`
  return `${prefix} ${name} is a little disappointed. (Giving up costs ${BALANCE.giveUpDamage} HP.)`
}
