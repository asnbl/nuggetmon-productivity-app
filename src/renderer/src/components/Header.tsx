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
  view
}: {
  page: Page
  onNavigate: (page: Page) => void
  view: GameView
}): React.JSX.Element {
  const { session, break: brk } = view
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
            aria-current={page === tab.id ? 'page' : undefined}
            data-testid={`nav-${tab.id}`}
          >
            {tab.label}
            {tab.id === 'focus' && session && page !== 'focus' && (
              <span
                className={cx(styles.live, session.alert !== 'none' && styles.liveAlert)}
                title="Session in progress"
              >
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

      <div className={styles.balance} title="Your nuggets">
        <Coins amount={view.nuggets} size="lg" testId="balance" />
      </div>
    </header>
  )
}
