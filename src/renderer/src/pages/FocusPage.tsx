import { useState } from 'react'
import { BALANCE } from '@shared/balance'
import { secondsUntilHurt, secondsUntilNextHit } from '@shared/danger'
import type { BreakKind, GameView, LiveBreak, LiveSession, OwnedMon, Settings } from '@shared/types'
import { formatClock, formatDuration } from '@shared/util'
import { AppPicker } from '../components/AppPicker'
import { Coins } from '../components/Coins'
import { CountdownRing } from '../components/CountdownRing'
import type { Page } from '../components/Header'
import { HpBar } from '../components/HpBar'
import { Modal } from '../components/Modal'
import { MonPortrait, type PortraitMood } from '../components/MonPortrait'
import { cx, findMon, giveUpIsFatal, monName, partnerOf, secondsOffTaskToFaint } from '../lib/game'
import { act } from '../lib/toast'
import { useTabs } from '../lib/useTabs'
import styles from './FocusPage.module.css'

type Mode = 'focus' | BreakKind

const MODES: { id: Mode; label: string; setting: keyof Settings }[] = [
  { id: 'focus', label: 'Focus', setting: 'focusMinutes' },
  { id: 'short', label: 'Short break', setting: 'shortBreakMinutes' },
  { id: 'long', label: 'Long break', setting: 'longBreakMinutes' }
]
const MODE_IDS = MODES.map((m) => m.id)

export function FocusPage({
  view,
  onNavigate
}: {
  view: GameView
  onNavigate: (page: Page) => void
}): React.JSX.Element {
  if (view.session) return <RunningSession view={view} session={view.session} />
  if (view.break) return <RunningBreak brk={view.break} />
  return <SessionSetup view={view} onNavigate={onNavigate} />
}

// ---------------------------------------------------------------------------------------
// Before a session
// ---------------------------------------------------------------------------------------

function SessionSetup({
  view,
  onNavigate
}: {
  view: GameView
  onNavigate: (page: Page) => void
}): React.JSX.Element {
  const [mode, setMode] = useState<Mode>('focus')
  const [starting, setStarting] = useState(false)
  const tabs = useTabs(MODE_IDS, mode, setMode)
  const current = MODES.find((m) => m.id === mode)!
  const minutes = view.settings[current.setting]
  const isBreak = mode !== 'focus'
  const limits = isBreak
    ? { min: BALANCE.minBreakMinutes, max: BALANCE.maxBreakMinutes }
    : { min: BALANCE.minFocusMinutes, max: BALANCE.maxFocusMinutes }

  const partner = partnerOf(view)
  const maxStake = Math.floor((minutes * 60) / BALANCE.secondsPerNugget)
  const maxBonus = Math.round(maxStake * BALANCE.perfectFocusBonus)

  const blockers: string[] = []
  if (!isBreak && view.allowlist.length === 0) blockers.push('Pick at least one productive app.')
  if (!isBreak && !partner) blockers.push('Choose a partner Nuggetmon.')

  const setMinutes = (value: number): void => {
    const next = Math.round(Math.min(limits.max, Math.max(limits.min, value)))
    if (Number.isFinite(next) && next !== minutes) {
      void act(window.nuggetmon.updateSettings({ [current.setting]: next }))
    }
  }

  const start = async (): Promise<void> => {
    setStarting(true)
    try {
      if (isBreak) await act(window.nuggetmon.startBreak(mode))
      else await act(window.nuggetmon.startSession(minutes))
    } finally {
      setStarting(false)
    }
  }

  return (
    <div className={styles.setup}>
      <section className={cx('card', styles.timerCard)}>
        <h2>Set timer</h2>

        <div className={styles.modes} {...tabs.listProps} aria-label="Timer type">
          {MODES.map((m) => (
            <button
              key={m.id}
              {...tabs.tabProps(m.id)}
              className={cx(styles.mode, mode === m.id && styles.modeActive)}
            >
              {m.label}
            </button>
          ))}
        </div>

        <div className={styles.modePanel} {...tabs.panelProps(mode)}>
          <div className={styles.minutes}>
            <button
              className="btn"
              onClick={() => setMinutes(minutes - (minutes > 10 ? 5 : 1))}
              disabled={minutes <= limits.min}
              aria-label="Less time"
            >
              −
            </button>
            <MinutesInput key={`${mode}-${minutes}`} value={minutes} onCommit={setMinutes} />
            <button
              className="btn"
              onClick={() => setMinutes(minutes + (minutes >= 10 ? 5 : 1))}
              disabled={minutes >= limits.max}
              aria-label="More time"
            >
              +
            </button>
          </div>

          {isBreak ? (
            <p className="muted">
              Breaks aren&apos;t tracked. Stretch, grab some water and rest your eyes.
            </p>
          ) : (
            <p className="muted">
              Stay focused the whole time to earn up to <Coins amount={maxStake} size="sm" /> plus a{' '}
              <strong>+{maxBonus}</strong> perfect-focus bonus.
            </p>
          )}

          {!isBreak && (
            <div className={styles.partner}>
              {partner ? (
                <>
                  <MonPortrait speciesId={partner.speciesId} size={76} mood="happy" />
                  <div className={styles.partnerInfo}>
                    <span className="faint small">Your partner</span>
                    <strong className={styles.partnerName}>{monName(partner)}</strong>
                    <HpBar hp={partner.hp} maxHp={partner.maxHp} size="sm" />
                  </div>
                </>
              ) : (
                <p className="muted">No partner yet.</p>
              )}
              <button className="btn btn-small" onClick={() => onNavigate('collection')}>
                Change
              </button>
            </div>
          )}

          {!isBreak && partner && giveUpIsFatal(partner.hp) && <FragileNote mon={partner} />}

          <div className={styles.startRow}>
            <button
              className="btn btn-primary btn-big"
              onClick={() => void start()}
              disabled={blockers.length > 0 || starting}
              data-testid="start-button"
            >
              {isBreak ? 'Start break' : 'START'} <span aria-hidden="true">→</span>
            </button>
            {blockers.map((b) => (
              <p key={b} className="muted small">
                {b}
              </p>
            ))}
          </div>

          {!isBreak && <RulesStrip name={partner ? monName(partner) : 'Your partner'} />}
        </div>
      </section>

      <section className={cx('card', styles.appsCard)}>
        <h2>Productive apps</h2>
        <p className="muted small">
          Anything else makes {partner ? monName(partner) : 'your partner'} suspicious. Browsers can
          be limited to tabs whose title contains certain words.
        </p>
        <AppPicker allowlist={view.allowlist} />
      </section>

      <section className={styles.today}>
        <Stat label="Focused today" value={formatDuration(view.today.focusSeconds)} />
        <Stat label="Sessions today" value={String(view.today.completed)} />
        <Stat label="Nuggetdex" value={`${view.discovered.length}/64`} />
      </section>
    </div>
  )
}

function MinutesInput({
  value,
  onCommit
}: {
  value: number
  onCommit: (minutes: number) => void
}): React.JSX.Element {
  const [text, setText] = useState(String(value))
  const commit = (): void => {
    const parsed = Number(text)
    if (text.trim() === '' || !Number.isFinite(parsed)) setText(String(value))
    else onCommit(parsed)
  }
  return (
    <label className={styles.minutesField}>
      <input
        className={styles.minutesInput}
        inputMode="numeric"
        value={text}
        onChange={(e) => setText(e.target.value.replace(/[^\d]/g, ''))}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
        }}
        aria-label="Minutes"
        data-testid="minutes-input"
      />
      <span className="muted">min</span>
    </label>
  )
}

/** The accountability rules, built from BALANCE so the copy can never drift from the game. */
function RulesStrip({ name }: { name: string }): React.JSX.Element {
  // Non-breaking spaces keep each number on the same line as its unit.
  const sec = (n: number): string => `${n}\u00a0s`
  return (
    <div className={styles.rules}>
      <ol className={styles.rulesSteps} aria-label="What happens when you leave your apps">
        <li>
          <strong>{sec(BALANCE.suspicionWarnAt)}</strong> off task: {name} warns you
        </li>
        <li>
          <strong>{sec(BALANCE.suspicionHurtAt)}</strong>: −{BALANCE.damagePerHit}
          {'\u00a0'}HP every {sec(BALANCE.secondsPerHit)}
        </li>
        <li className={styles.rulesFatal}>
          <strong>0{'\u00a0'}HP</strong>: gone for good
        </li>
      </ol>
      <p className="muted small">
        Getting back to work stops it at once. Giving up after {sec(BALANCE.freeCancelSeconds)}{' '}
        costs {BALANCE.giveUpDamage}
        {'\u00a0'}HP.
      </p>
    </div>
  )
}

function FragileNote({ mon }: { mon: OwnedMon }): React.JSX.Element {
  const name = monName(mon)
  return (
    <p className={styles.fragile} data-testid="fragile-note">
      <strong>{name} is fragile.</strong> With {Math.ceil(mon.hp)} HP left, giving up after the
      first {BALANCE.freeCancelSeconds} s or about {secondsOffTaskToFaint(mon.hp)} s off task would
      be fatal.
    </p>
  )
}

function Stat({ label, value }: { label: string; value: string }): React.JSX.Element {
  return (
    <div className={styles.stat}>
      <span className={styles.statValue}>{value}</span>
      <span className="muted small">{label}</span>
    </div>
  )
}

// ---------------------------------------------------------------------------------------
// During a session
// ---------------------------------------------------------------------------------------

type Status = 'starting' | 'on' | 'neutral' | 'off' | 'warning' | 'hurting'

/** Where the warning threshold sits on the suspicion meter (0–1). */
const WARN_AT = BALANCE.suspicionWarnAt / BALANCE.suspicionHurtAt

/** How long (session seconds) the "calmed down" line stays after you get back to work. */
const RELIEF_SECONDS = 5

const STATUS_COLOR: Record<Status, string> = {
  starting: 'var(--header)',
  on: 'var(--ok)',
  neutral: 'var(--header)',
  off: 'var(--warn)',
  warning: 'var(--warn)',
  hurting: 'var(--anger)'
}

function statusOf(session: LiveSession): Status {
  // Before the first check of the foreground window, don't flash "Not counted".
  if (session.elapsedSeconds === 0 && session.activity === 'neutral') return 'starting'
  if (session.activity === 'on') return 'on'
  if (session.activity === 'neutral') return 'neutral'
  if (session.alert === 'hurting') return 'hurting'
  if (session.alert === 'warning') return 'warning'
  return 'off'
}

function RunningSession({
  view,
  session
}: {
  view: GameView
  session: LiveSession
}): React.JSX.Element {
  const [confirming, setConfirming] = useState(false)
  const partner = findMon(view, session.partnerUid)
  const name = partner ? monName(partner) : 'Your partner'
  const status = statusOf(session)

  // Coming back from a warning earns a short "phew" (adjusting state during render).
  const [prevStatus, setPrevStatus] = useState(status)
  const [reliefUntil, setReliefUntil] = useState(-1)
  if (status !== prevStatus) {
    setPrevStatus(status)
    if (status === 'on' && (prevStatus === 'warning' || prevStatus === 'hurting')) {
      setReliefUntil(session.elapsedSeconds + RELIEF_SECONDS)
    }
  }
  const relieved = status === 'on' && session.elapsedSeconds < reliefUntil
  const free = session.freeCancelRemaining > 0
  const fatal = !free && giveUpIsFatal(session.partnerHp)
  const hpNow = Math.ceil(session.partnerHp)
  const progress = session.elapsedSeconds / session.plannedSeconds

  const mood: PortraitMood =
    status === 'hurting' ? 'hurt' : status === 'warning' || status === 'off' ? 'worried' : 'happy'

  const headline: Record<Status, string> = {
    starting: 'Getting started…',
    on: 'On task',
    neutral: 'Not counted',
    off: 'Off task',
    warning: `${name} is watching you!!`,
    hurting: `${name} is losing HP!`
  }
  const app = session.currentApp ?? 'This app'
  const detail: Record<Status, string> = {
    starting: `Checking which app is in front. ${name} is on watch.`,
    on: relieved ? `Phew, ${name} calmed down.` : (session.currentApp ?? ''),
    neutral: 'Nuggetmon itself, or you are away. Time here neither earns nor hurts.',
    off: `${app} isn't on your list. ${name} noticed…`,
    warning: `${app} isn't on your list. Get back to work before ${name} gets hurt.`,
    hurting: `${app} is costing ${name} HP. Hurry back!`
  }

  // Time left before things get worse, shown as a draining bar.
  const toHurt = secondsUntilHurt(session)
  const toHit = secondsUntilNextHit(session)
  const countdown =
    status === 'hurting' && toHit !== null
      ? {
          label: `Next −${BALANCE.damagePerHit} HP in`,
          seconds: toHit,
          ratio: toHit / BALANCE.secondsPerHit
        }
      : (status === 'off' || status === 'warning') && toHurt !== null
        ? { label: 'HP loss in', seconds: toHurt, ratio: toHurt / BALANCE.suspicionHurtAt }
        : null

  const suspicionRatio = Math.min(1, session.suspicion / BALANCE.suspicionHurtAt)
  const suspicionLabel =
    session.suspicion <= 0
      ? 'Calm'
      : session.activity === 'on'
        ? 'Calming down'
        : session.suspicion >= BALANCE.suspicionHurtAt
          ? 'Furious'
          : session.suspicion >= BALANCE.suspicionWarnAt
            ? 'Suspicious'
            : 'Uneasy'
  const announcement = relieved ? `${headline.on}. ${detail.on}` : headline[status]

  const giveUp = (): void => {
    setConfirming(false)
    void act(window.nuggetmon.giveUp())
  }

  return (
    <div className={styles.running}>
      <section className={cx('card', styles.ringCard)}>
        <CountdownRing progress={progress} color={STATUS_COLOR[status]}>
          <span className={styles.clock} data-testid="session-clock">
            {formatClock(session.remainingSeconds)}
          </span>
          <span className="muted small">of {formatClock(session.plannedSeconds)} focus</span>
        </CountdownRing>

        {/* Announce status changes (never the ticking clock); losing HP interrupts. */}
        <p className="sr-only" role="status">
          {status === 'hurting' ? '' : announcement}
        </p>
        <p className="sr-only" aria-live="assertive">
          {status === 'hurting' ? `${headline.hurting} ${detail.hurting}` : ''}
        </p>

        <div className={cx(styles.status, styles[`status_${status}`])} data-testid="session-status">
          <span className={styles.statusDot} />
          <div className={styles.statusBody}>
            <strong>{headline[status]}</strong>
            {detail[status] && <p className={styles.statusDetail}>{detail[status]}</p>}
            {countdown && (
              <div className={styles.countdown} data-testid="danger-countdown">
                <span>
                  {countdown.label} <strong>{formatClock(countdown.seconds)}</strong>
                </span>
                <div className={styles.countdownTrack} aria-hidden="true">
                  <div
                    className={styles.countdownFill}
                    style={{ width: `${Math.min(1, countdown.ratio) * 100}%` }}
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      <section className={cx('card', styles.partnerCard)}>
        <MonPortrait speciesId={partner?.speciesId ?? 'nugget'} size={180} mood={mood} />
        <h2 className={styles.bigName}>{name}</h2>
        <div className={styles.meters}>
          <HpBar hp={session.partnerHp} maxHp={partner?.maxHp ?? BALANCE.maxHp} size="lg" />
          <div className={styles.suspicion}>
            <span className={styles.meterLabel}>
              Mood: <strong>{suspicionLabel}</strong>
            </span>
            <div
              className={styles.suspicionTrack}
              role="meter"
              aria-label="Suspicion"
              aria-valuemin={0}
              aria-valuemax={BALANCE.suspicionHurtAt}
              aria-valuenow={Math.min(BALANCE.suspicionHurtAt, Math.round(session.suspicion))}
              aria-valuetext={suspicionLabel}
            >
              <div className={styles.suspicionFill} style={{ width: `${suspicionRatio * 100}%` }} />
              <span className={styles.suspicionMark} style={{ left: `${WARN_AT * 100}%` }} />
            </div>
            <div className={styles.suspicionScale} aria-hidden="true">
              <span style={{ left: `${WARN_AT * 100}%` }}>Warning</span>
              <span style={{ left: '100%' }}>HP loss</span>
            </div>
          </div>
        </div>

        <div className={styles.stakeRow}>
          <div className={styles.stake}>
            <Coins amount={session.stake} size="lg" testId="session-stake" />
            <span className="muted small">at stake</span>
          </div>
          <div className={styles.stakeNotes}>
            <span className={cx('small', !session.bonusIntact && styles.lost)}>
              {session.bonusIntact
                ? `+${Math.round(BALANCE.perfectFocusBonus * 100)}% perfect-focus bonus intact`
                : 'Perfect-focus bonus lost'}
            </span>
            <span className="muted small">
              Focused {formatClock(session.focusedSeconds)} · paid out only if you finish
            </span>
          </div>
        </div>

        <button
          className={cx('btn', free ? 'btn-quiet' : 'btn-danger')}
          onClick={() => (free ? giveUp() : setConfirming(true))}
          data-testid="give-up"
        >
          {free ? `Cancel (free for ${formatClock(session.freeCancelRemaining)})` : 'Give up…'}
        </button>
      </section>

      {confirming && (
        <Modal
          label={fatal ? `${name} won't survive this` : 'Give up?'}
          onClose={() => setConfirming(false)}
        >
          <MonPortrait
            speciesId={partner?.speciesId ?? 'nugget'}
            size={110}
            mood={fatal ? 'hurt' : 'worried'}
          />
          <h2 className={styles.modalTitle}>
            {fatal ? `${name} won't survive this` : 'Give up this session?'}
          </h2>
          {fatal ? (
            <p className="muted">
              Giving up costs {BALANCE.giveUpDamage} HP and {name} has only {hpNow} left.{' '}
              <strong className={styles.fatalLine}>
                {name} will be gone for good and rest in the Memorial.
              </strong>{' '}
              The {session.stake} nuggets at stake are lost too.
            </p>
          ) : (
            <p className="muted">
              {name} will lose {BALANCE.giveUpDamage} HP ({hpNow} → {hpNow - BALANCE.giveUpDamage})
              and the {session.stake} nuggets at stake will be lost.
            </p>
          )}
          <div className={styles.modalActions}>
            <button className="btn btn-primary" onClick={() => setConfirming(false)} autoFocus>
              Keep going
            </button>
            <button className="btn btn-danger" onClick={giveUp}>
              {fatal ? `Give up and lose ${name}` : 'Give up'}
            </button>
          </div>
        </Modal>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------------------
// During a break
// ---------------------------------------------------------------------------------------

function RunningBreak({ brk }: { brk: LiveBreak }): React.JSX.Element {
  return (
    <div className={styles.breakWrap}>
      <section className={cx('card', styles.breakCard)}>
        <h2>{brk.kind === 'long' ? 'Long break' : 'Short break'}</h2>
        <CountdownRing progress={brk.elapsedSeconds / brk.plannedSeconds} color="var(--break)">
          <span className={styles.clock}>{formatClock(brk.remainingSeconds)}</span>
          <span className="muted small">break</span>
        </CountdownRing>
        <p className="muted">
          Nothing is tracked right now. Stand up, stretch and look at something far away.
        </p>
        <button className="btn" onClick={() => void act(window.nuggetmon.skipBreak())}>
          Skip break
        </button>
      </section>
    </div>
  )
}
