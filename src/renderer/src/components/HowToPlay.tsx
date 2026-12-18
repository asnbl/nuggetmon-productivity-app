import { BALANCE } from '@shared/balance'
import { ROSTER } from '@shared/roster'
import { useEffect, useState, type ReactNode } from 'react'
import { UI } from '../lib/assets'
import { Modal } from './Modal'
import { PixelSprite } from './PixelSprite'
import styles from './HowToPlay.module.css'

/** A question mark, 6×9 pixels: as tall as the speaker beside it. */
// prettier-ignore
const QUESTION = [
  '.####.',
  '##..##',
  '....##',
  '...##.',
  '..##..',
  '..##..',
  '......',
  '..##..',
  '..##..'
] as const

const ICON_CLASSES = { '#': styles.iconInk }

const LOCKED_TITLE = 'Watch the pull, or press Space to skip'

/**
 * The header's "?" button and the short guide it opens. F1 opens it too, as it does in most
 * Windows apps. Not "?" itself: a lone character key would also fire while typing.
 */
export function HowToPlay({
  locked = false
}: {
  /** A capsule is coming out. Like the tabs, the guide waits rather than cover the show. */
  locked?: boolean
}): React.JSX.Element {
  const [open, setOpen] = useState(false)

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'F1' || e.repeat || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return
      e.preventDefault()
      if (locked || document.querySelector('[role="dialog"]')) return
      setOpen(true)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [locked])

  return (
    <>
      <button
        className={styles.button}
        onClick={() => setOpen(true)}
        disabled={locked}
        aria-label="How to play"
        title={locked ? LOCKED_TITLE : 'How to play (F1)'}
        aria-keyshortcuts="F1"
        data-testid="help-button"
      >
        <PixelSprite rows={QUESTION} classes={ICON_CLASSES} className={styles.icon} />
      </button>
      {open && <Guide onClose={() => setOpen(false)} />}
    </>
  )
}

/** Keeps a number on the same line as its unit. */
const unit = (n: number, what: string): string => `${n}\u00a0${what}`
const nuggets = (n: number): string => unit(n, n === 1 ? 'nugget' : 'nuggets')

/**
 * The whole game in six steps. The numbers come from BALANCE, so the guide can't drift from
 * the rules. Focus lands on the dialog itself, so a screen reader starts from the top.
 */
function Guide({ onClose }: { onClose: () => void }): React.JSX.Element {
  const bonus = Math.round(BALANCE.perfectFocusBonus * 100)
  return (
    <Modal label="How to play" onClose={onClose} className={styles.dialog} testId="guide">
      <div className={styles.top}>
        <img className={styles.nugget} src={UI.logo} alt="" draggable={false} />
        <h2 className={styles.title}>How to play</h2>
      </div>

      <ol className={styles.steps}>
        <Step n={1} title="Pick your work apps">
          On the Focus page, tick the apps you work in. Add a title filter to count only some
          browser tabs.
        </Step>
        <Step n={2} title="Start a session">
          Pick a length and a partner, then press Start. Your partner keeps watch while you work.
        </Step>
        <Step n={3} title="Stay on task">
          Every {unit(BALANCE.secondsPerDrop, 's')} in your work apps puts{' '}
          {nuggets(BALANCE.nuggetsPerDrop)} at stake. Wander off and your partner warns you at{' '}
          {unit(BALANCE.suspicionWarnAt, 's')}, then starts losing HP at{' '}
          {unit(BALANCE.suspicionHurtAt, 's')} until you come back. At {unit(0, 'HP')} it&apos;s
          gone for good.
        </Step>
        <Step n={4} title="Finish to get paid">
          The stake is paid only when the session ends, plus {bonus}% if you were never warned.
          Giving up after the first {unit(BALANCE.freeCancelSeconds, 's')} costs{' '}
          {unit(BALANCE.giveUpDamage, 'HP')}, and closing the app counts as giving up.
        </Step>
        <Step n={5} title="Cash in partner bonuses">
          Once a day, each Nuggetmon pays {nuggets(BALANCE.partnerBonusPerLevel)} × its level for a
          session you finish together (at least {unit(BALANCE.partnerBonusMinFocusMinutes, 'min')}{' '}
          of focus). A check on its card means it&apos;s ready.
        </Step>
        <Step n={6} title="Open capsules">
          Each capsule costs {nuggets(BALANCE.pullCost)} and holds one of {ROSTER.length} Nuggetmon.
          Your team and the Nuggetdex are in the Collection.
        </Step>
      </ol>

      <div className={styles.footer}>
        <ul className={styles.keys} aria-label="Shortcuts">
          <li>
            <kbd>Ctrl</kbd>+<kbd>Enter</kbd> Start
          </li>
          <li>
            <kbd>Space</kbd> Pull
          </li>
          <li>
            <kbd>Ctrl</kbd>+<kbd>M</kbd> Mute
          </li>
        </ul>
        <button className="btn" onClick={onClose} data-testid="guide-close">
          Got it
        </button>
      </div>
    </Modal>
  )
}

function Step({
  n,
  title,
  children
}: {
  n: number
  title: string
  children: ReactNode
}): React.JSX.Element {
  return (
    <li className={styles.step}>
      {/* The list already numbers the steps for screen readers. */}
      <span className={styles.number} aria-hidden="true">
        {n}
      </span>
      <div>
        <h3 className={styles.stepTitle}>{title}</h3>
        <p className={styles.stepText}>{children}</p>
      </div>
    </li>
  )
}
