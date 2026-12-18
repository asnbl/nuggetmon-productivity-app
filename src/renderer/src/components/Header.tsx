import type { GameView } from '@shared/types'
import { formatClock } from '@shared/util'
import { UI } from '../lib/assets'
import { cx } from '../lib/game'
import { Coins } from './Coins'
import { SoundControl } from './SoundControl'
import styles from './Header.module.css'

export type Page = 'focus' | 'gacha' | 'collection'

const TABS: { id: Page; label: string }[] = [
  { id: 'focus', label: 'Focus' },
  { id: 'gacha', label: 'Capsules' },
  { id: 'collection', label: 'Collection' }
]

export function Header({
  page,
  onNavigate,
  view,
  locked = false
}: {
  page: Page
  onNavigate: (page: Page) => void
  view: GameView
  /** A capsule is coming out: the pages wait until it's open. The sound button never does. */
  locked?: boolean
}): React.JSX.Element {
  const { session, break: brk } = view
  // Neutral time pauses an alert without clearing it, so only off-task time shows red.
  const alerting = session !== null && session.alert !== 'none' && session.activity === 'off'
  return (
    <header className={styles.header}>
      <div className={styles.brand}>
        <img className={styles.logo} src={UI.logo} alt="" draggable={false} />
        <h1 className={styles.title}>NUGGETMON</h1>
        {view.isDev && view.timeScale > 1 && (
          <span className={styles.dev} title="Set by NUGGETMON_TIME_SCALE" data-testid="dev-badge">
            dev ×{view.timeScale}
          </span>
        )}
      </div>

      <nav className={styles.tabs} aria-label="Pages">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            className={cx(styles.tab, page === tab.id && styles.active)}
            onClick={() => onNavigate(tab.id)}
            disabled={locked}
            title={locked ? 'Watch the pull, or press Space to skip' : undefined}
            aria-current={page === tab.id ? 'page' : undefined}
            data-testid={`nav-${tab.id}`}
          >
            {tab.label}
            {tab.id === 'focus' && session && page !== 'focus' && (
              <span
                className={cx(styles.live, alerting && styles.liveAlert)}
                title={alerting ? 'Your partner is in trouble' : 'Session in progress'}
                data-testid="nav-live"
              >
                {alerting && <span className={styles.liveDot} aria-hidden />}
                {formatClock(session.remainingSeconds)}
              </span>
            )}
            {tab.id === 'focus' && brk && page !== 'focus' && (
              <span className={cx(styles.live, styles.liveBreak)} title="Break in progress">
                {formatClock(brk.remainingSeconds)}
              </span>
            )}
          </button>
        ))}
      </nav>

      <SoundControl />

      {/* The balance is what capsules cost, so it takes you to them. */}
      <button
        className={styles.balance}
        onClick={() => onNavigate('gacha')}
        disabled={locked}
        title={locked ? 'Watch the pull, or press Space to skip' : 'Spend nuggets on capsules'}
        data-testid="balance-button"
      >
        <Coins amount={view.nuggets} size="lg" testId="balance" />
      </button>
    </header>
  )
}
