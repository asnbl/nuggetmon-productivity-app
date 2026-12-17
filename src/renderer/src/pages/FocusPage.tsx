import { useEffect, useRef, useState } from 'react'
import { BALANCE } from '@shared/balance'
import { ROSTER, STARTER_SPECIES_ID } from '@shared/roster'
import {
  dangerCountdown,
  secondsUntilCalm,
  secondsUntilHurt,
  secondsUntilNextHit
} from '@shared/danger'
import { findMon, isAlive, monName } from '@shared/mons'
import type { BreakKind, GameView, LiveBreak, LiveSession, OwnedMon, Settings } from '@shared/types'
import { formatClock, formatDuration } from '@shared/util'
import { AppPicker } from '../components/AppPicker'
import { Blocks } from '../components/Blocks'
import { Coins } from '../components/Coins'
import { CountdownRing } from '../components/CountdownRing'
import { HpBar } from '../components/HpBar'
import { Modal } from '../components/Modal'
import { MonPortrait, type PortraitMood } from '../components/MonPortrait'
import { PartnerPicker } from '../components/PartnerPicker'
import { cx, giveUpIsFatal, healthiestSpare, partnerOf, secondsOffTaskToFaint } from '../lib/game'
import { act } from '../lib/toast'
import { useShortWindow } from '../lib/useMediaQuery'
import { useTabs } from '../lib/useTabs'
import styles from './FocusPage.module.css'

type Mode = 'focus' | BreakKind

const MODES: { id: Mode; label: string; setting: keyof Settings }[] = [
  { id: 'focus', label: 'Focus', setting: 'focusMinutes' },
  { id: 'short', label: 'Short break', setting: 'shortBreakMinutes' },
  { id: 'long', label: 'Long break', setting: 'longBreakMinutes' }
]
const MODE_IDS = MODES.map((m) => m.id)

export function FocusPage({ view }: { view: GameView }): React.JSX.Element {
  if (view.session) return <RunningSession view={view} session={view.session} />
  if (view.break) return <RunningBreak view={view} brk={view.break} />
  return <SessionSetup view={view} />
}

// ---------------------------------------------------------------------------------------
// Before a session
// ---------------------------------------------------------------------------------------

const PRESETS: Record<Mode, number[]> = { focus: [15, 25, 50], short: [5, 10], long: [15, 30] }

function SessionSetup({ view }: { view: GameView }): React.JSX.Element {
  const [mode, setMode] = useState<Mode>('focus')
  const [starting, setStarting] = useState(false)
  const [picking, setPicking] = useState(false)
  const minutesRef = useRef<HTMLInputElement>(null)
  const short = useShortWindow()
  const tabs = useTabs(MODE_IDS, mode, setMode)
  const current = MODES.find((m) => m.id === mode)!
  const minutes = view.settings[current.setting]
  const isBreak = mode !== 'focus'
  const limits = isBreak
    ? { min: BALANCE.minBreakMinutes, max: BALANCE.maxBreakMinutes }
    : { min: BALANCE.minFocusMinutes, max: BALANCE.maxFocusMinutes }

  const partner = partnerOf(view)
  const fragile = !!partner && giveUpIsFatal(partner.hp)
  const maxStake = Math.floor((minutes * 60) / BALANCE.secondsPerNugget)
  const maxBonus = Math.round(maxStake * BALANCE.perfectFocusBonus)
  const note = partnerChangeNote(view, partner)

  const blockers: string[] = []
  if (!isBreak && view.allowlist.length === 0) blockers.push('Pick at least one productive app.')
  if (!isBreak && !partner) blockers.push('Choose a partner Nuggetmon.')
  const canStart = blockers.length === 0 && !starting

  const clampMinutes = (value: number): number =>
    Math.round(Math.min(limits.max, Math.max(limits.min, value)))

  const setMinutes = (value: number): void => {
    const next = clampMinutes(value)
    if (Number.isFinite(next) && next !== minutes) {
      void act(window.nuggetmon.updateSettings({ [current.setting]: next }))
    }
  }

  /** `typed` is a not-yet-committed value from the minutes box (Ctrl+Enter while typing). */
  const start = async (typed?: number): Promise<void> => {
    if (!canStart) return
    setStarting(true)
    try {
      let length = minutes
      if (typed !== undefined && Number.isFinite(typed)) {
        length = clampMinutes(typed)
        if (length !== minutes) {
          const saved = await act(window.nuggetmon.updateSettings({ [current.setting]: length }))
          if (!saved.ok) return
        }
      }
      if (isBreak) await act(window.nuggetmon.startBreak(mode))
      else await act(window.nuggetmon.startSession(length))
    } finally {
      setStarting(false)
    }
  }

  // Ctrl+Enter starts from anywhere on the page, including mid-edit in the minutes box.
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Enter' || !(e.ctrlKey || e.metaKey) || e.repeat) return
      if (document.querySelector('[role="dialog"]')) return
      e.preventDefault()
      const input = minutesRef.current
      const editing = input !== null && document.activeElement === input && input.value !== ''
      void start(editing ? Number(input.value) : undefined)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  return (
    <div className={styles.setup}>
      <section className={cx('card', styles.timerCard)}>
        <div className={styles.hero}>
          {partner ? (
            <>
              <MonPortrait
                speciesId={partner.speciesId}
                size={short ? 88 : 136}
                mood={isBreak ? 'sleeping' : fragile ? 'worried' : 'happy'}
              />
              <div className={styles.heroInfo}>
                {/* After a death, the new partner explains the hand-over in its own voice. */}
                <p
                  className={styles.heroSpeech}
                  data-testid={note && !isBreak ? 'partner-note' : undefined}
                >
                  {(!isBreak && note) ||
                    partnerLine({ isBreak, fragile, minutes, hasApps: view.allowlist.length > 0 })}
                </p>
                <div className={styles.heroName}>
                  <h2 data-testid="partner-name">{monName(partner)}</h2>
                  <button
                    className="btn btn-small"
                    onClick={() => setPicking(true)}
                    data-testid="change-partner"
                  >
                    Change
                  </button>
                </div>
                <HpBar name={monName(partner)} hp={partner.hp} maxHp={partner.maxHp} size="sm" />
              </div>
            </>
          ) : (
            <p className="muted">No partner yet.</p>
          )}
        </div>

        {!isBreak && partner && fragile && (
          <FragileNote mon={partner} spare={healthiestSpare(view, partner.uid)} />
        )}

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
          {/* One control for the length: the usual picks, or type your own. */}
          <div className={styles.lengths} role="group" aria-label="Length">
            {PRESETS[mode].map((preset) => (
              <button
                key={preset}
                className={cx(styles.segment, preset === minutes && styles.segmentActive)}
                aria-pressed={preset === minutes}
                onClick={() => setMinutes(preset)}
              >
                {preset} min
              </button>
            ))}
            <MinutesInput
              key={`${mode}-${minutes}`}
              value={minutes}
              custom={!PRESETS[mode].includes(minutes)}
              limits={limits}
              onCommit={setMinutes}
              inputRef={minutesRef}
            />
          </div>

          {isBreak ? (
            <p className={styles.earn}>
              Breaks aren&apos;t tracked. Stretch, grab some water and rest your eyes.
            </p>
          ) : (
            <p className={styles.earn}>
              Earn up to <Coins amount={maxStake} size="sm" /> (+{maxBonus} for perfect focus) ·{' '}
              {partner ? monName(partner) : 'Your partner'} heals {BALANCE.healOnComplete}
              {'\u00a0'}HP
            </p>
          )}

          <div className={styles.startRow}>
            <button
              className="btn btn-primary btn-big"
              onClick={() => void start()}
              disabled={!canStart}
              data-testid="start-button"
            >
              Start {minutes} min {isBreak ? 'break' : 'focus'} <span aria-hidden="true">→</span>
            </button>
            {blockers.length > 0 ? (
              <div className={styles.blockers}>
                {blockers.map((b) => (
                  <p key={b} className="muted small">
                    {b}
                  </p>
                ))}
              </div>
            ) : (
              <p className="muted small">
                or <kbd>Ctrl</kbd>+<kbd>Enter</kbd>
              </p>
            )}
          </div>

          {!isBreak && <RulesLine />}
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

      <p className={styles.today}>
        Today: <strong>{formatDuration(view.today.focusSeconds)}</strong> focused ·{' '}
        <strong>{view.today.completed}</strong> session{view.today.completed === 1 ? '' : 's'}{' '}
        completed · Nuggetdex{' '}
        <strong>
          {view.discovered.length}/{ROSTER.length}
        </strong>
      </p>

      {picking && <PartnerPicker view={view} onClose={() => setPicking(false)} />}
    </div>
  )
}

/** What the partner says on the setup screen. */
function partnerLine({
  isBreak,
  fragile,
  minutes,
  hasApps
}: {
  isBreak: boolean
  fragile: boolean
  minutes: number
  hasApps: boolean
}): string {
  if (isBreak) return 'Break time? I could use a nap.'
  if (!hasApps) return "Tick the apps you work in, and I'll keep watch."
  if (fragile) return "I'm not feeling great… please don't wander off."
  return `Ready when you are! ${minutes} minutes?`
}

/**
 * After a death the healthiest survivor (or a fresh Nugget) takes over automatically. The new
 * partner says so here, where the next session starts, rather than in the death screen.
 */
function partnerChangeNote(view: GameView, partner: OwnedMon | undefined): string | null {
  const last = view.recent[0]
  if (!last || !partner || last.partnerUid === partner.uid) return null
  const fallen = findMon(view, last.partnerUid)
  if (!fallen || isAlive(fallen)) return null
  const wanderedIn = partner.speciesId === STARTER_SPECIES_ID && partner.obtainedAt === last.endedAt
  return wanderedIn
    ? `${monName(fallen)} fell last session… I'm new here, but I'll keep watch.`
    : `${monName(fallen)} fell last session… I'll keep watch from now on.`
}

/**
 * The last segment of the length control: empty ("Custom") while a preset is picked, and the
 * number itself otherwise. Arrow keys step it; Enter or leaving the field saves it.
 */
function MinutesInput({
  value,
  custom,
  limits,
  onCommit,
  inputRef
}: {
  value: number
  custom: boolean
  limits: { min: number; max: number }
  onCommit: (minutes: number) => void
  inputRef: React.Ref<HTMLInputElement>
}): React.JSX.Element {
  const shown = custom ? String(value) : ''
  const [text, setText] = useState(shown)
  const commit = (): void => {
    const parsed = Number(text)
    if (text.trim() === '' || !Number.isFinite(parsed) || parsed === value) setText(shown)
    else onCommit(parsed)
  }
  return (
    <label className={cx(styles.segment, styles.custom, custom && styles.segmentActive)}>
      <input
        ref={inputRef}
        className={styles.customInput}
        type="number"
        min={limits.min}
        max={limits.max}
        step={1}
        placeholder="Custom"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          // Plain Enter saves; Ctrl+Enter is left for the page's start shortcut.
          if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) e.currentTarget.blur()
        }}
        aria-label="Custom length in minutes"
        data-testid="minutes-input"
      />
      {text !== '' && <span aria-hidden="true">min</span>}
    </label>
  )
}

/**
 * The accountability rules on one line, built from BALANCE so the copy can never drift from
 * the game. Shown before a session and again while it runs.
 */
function RulesLine(): React.JSX.Element {
  // Non-breaking spaces keep each number on the same line as its unit.
  const sec = (n: number): string => `${n}\u00a0s`
  return (
    <div className={styles.rules} data-testid="rules">
      <ol className={styles.rulesSteps} aria-label="What happens when you leave your apps">
        <li>
          <strong>{sec(BALANCE.suspicionWarnAt)}</strong> off task: warning
        </li>
        <li>
          <strong>{sec(BALANCE.suspicionHurtAt)}</strong>: −{BALANCE.damagePerHit}
          {'\u00a0'}HP every {sec(BALANCE.secondsPerHit)}
        </li>
        <li className={styles.rulesFatal}>
          <strong>0{'\u00a0'}HP</strong>: gone for good
        </li>
      </ol>
      <p className={styles.rulesNote}>
        Back on task stops the damage at once, but suspicion fades only as fast as it built up.
        Giving up after {sec(BALANCE.freeCancelSeconds)} costs {BALANCE.giveUpDamage}
        {'\u00a0'}HP.
      </p>
    </div>
  )
}

/** A partner one give-up from death is named as such, with a way out when there's a spare. */
function FragileNote({
  mon,
  spare
}: {
  mon: OwnedMon
  spare: OwnedMon | undefined
}): React.JSX.Element {
  const name = monName(mon)
  return (
    <div className={styles.fragile} data-testid="fragile-note">
      <p>
        <strong>{name} is fragile.</strong> Giving up or about {secondsOffTaskToFaint(mon.hp)}
        {'\u00a0'}s off task would be fatal.
      </p>
      {spare && (
        <button
          className="btn btn-small"
          onClick={() => void act(window.nuggetmon.setPartner(spare.uid))}
          data-testid="switch-partner"
        >
          Switch to {monName(spare)}
        </button>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------------------
// During a session
// ---------------------------------------------------------------------------------------

type Status = 'starting' | 'on' | 'neutral' | 'off' | 'warning' | 'hurting'

/** Where the warning threshold sits on the suspicion meter (0–1). */
const WARN_AT = BALANCE.suspicionWarnAt / BALANCE.suspicionHurtAt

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
  const short = useShortWindow()
  const partner = findMon(view, session.partnerUid)
  const name = partner ? monName(partner) : 'Your partner'
  const status = statusOf(session)

  // Back on task, suspicion drains only as fast as it built up. Remember how high it was on
  // the way back in, so the "calm again" bar drains from full (adjusting state during render).
  const [prevStatus, setPrevStatus] = useState(status)
  const [calmFrom, setCalmFrom] = useState(() => session.suspicion)
  if (status !== prevStatus) {
    setPrevStatus(status)
    if (status === 'on') setCalmFrom(session.suspicion)
  }
  const toCalm = secondsUntilCalm(session)
  const lingering = status === 'on' && toCalm > 0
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
  // Suspicion left over from a slip changes what the next one costs, so say so plainly.
  const lingerLine =
    session.suspicion >= BALANCE.suspicionHurtAt
      ? `Still furious: slip now and ${name} loses HP straight away.`
      : session.suspicion >= BALANCE.suspicionWarnAt
        ? `Still suspicious: slip now and ${name} warns you at once.`
        : `${name} is calming down.`
  const detail: Record<Status, string> = {
    starting: `Checking which app is in front. ${name} is on watch.`,
    on: lingering ? lingerLine : (session.currentApp ?? ''),
    neutral: 'Nuggetmon itself, or you are away. Time here neither earns nor hurts.',
    off: `${app} isn't on your list. ${name} noticed…`,
    warning: `${app} isn't on your list. Get back to work before ${name} gets hurt.`,
    hurting: `${app} is costing ${name} HP. Hurry back!`
  }

  // Time left before things change, shown as a draining bar: the next HP loss while off
  // task, or how long until suspicion has faded once you're back.
  const danger =
    status === 'off' || status === 'warning' || status === 'hurting'
      ? dangerCountdown({
          secondsToHurt: secondsUntilHurt(session),
          secondsToNextHit: secondsUntilNextHit(session)
        })
      : null
  const countdown = danger
    ? {
        label: danger.kind === 'hit' ? `Next −${BALANCE.damagePerHit} HP in` : 'HP loss in',
        seconds: danger.seconds,
        blocks: danger.blocks
      }
    : lingering
      ? {
          label: 'Calm again in',
          seconds: toCalm,
          blocks: Math.max(1, Math.ceil(calmFrom))
        }
      : null

  const suspicionOver = Math.ceil(session.suspicion - BALANCE.suspicionHurtAt)
  const suspicionLevel =
    session.suspicion <= 0
      ? 'Calm'
      : session.suspicion >= BALANCE.suspicionHurtAt
        ? 'Furious'
        : session.suspicion >= BALANCE.suspicionWarnAt
          ? 'Watching'
          : 'Uneasy'
  const calmNote = lingering ? ` · calm in ${formatClock(toCalm)}` : ''
  // Never the ticking clock: only the status, and what a slip would cost right now.
  const announcement = lingering ? `${headline.on}. ${lingerLine}` : headline[status]

  const giveUp = (): void => {
    setConfirming(false)
    void act(window.nuggetmon.giveUp())
  }

  return (
    <div className={styles.running}>
      <section className={cx('card', styles.ringCard)}>
        <CountdownRing progress={progress} color={STATUS_COLOR[status]} size={short ? 200 : 260}>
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
                  {/* A block per second, lit to match the clock beside it. */}
                  <Blocks
                    count={countdown.blocks}
                    lit={Math.ceil(countdown.seconds)}
                    on={styles.countdownOn}
                  />
                </div>
              </div>
            )}
          </div>
        </div>

        <RulesLine />
      </section>

      <section className={cx('card', styles.partnerCard)}>
        <MonPortrait
          speciesId={partner?.speciesId ?? 'nugget'}
          size={short ? 128 : 180}
          mood={mood}
        />
        <h2 className={styles.bigName}>{name}</h2>
        <div className={styles.meters}>
          <HpBar
            name={name}
            hp={session.partnerHp}
            maxHp={partner?.maxHp ?? BALANCE.maxHp}
            size="lg"
          />
          <div className={styles.suspicion}>
            <div className={styles.meterLabel}>
              <span data-testid="suspicion-label">
                Suspicion: <strong>{suspicionLevel}</strong>
                {calmNote}
              </span>
              {suspicionOver > 0 && (
                // Past the HP-loss line the bar is full; this is how far past it is.
                <span className={styles.suspicionOver}>+{suspicionOver}&nbsp;s</span>
              )}
            </div>
            <div
              className={styles.suspicionTrack}
              role="meter"
              aria-label="Suspicion"
              aria-valuemin={0}
              aria-valuemax={Math.max(BALANCE.suspicionHurtAt, Math.ceil(session.suspicion))}
              aria-valuenow={Math.round(session.suspicion)}
              aria-valuetext={`${suspicionLevel}${calmNote}`}
            >
              {/* A block per second of suspicion, tinted from the warning line on. */}
              <Blocks
                count={BALANCE.suspicionHurtAt}
                lit={Math.ceil(session.suspicion)}
                on={styles.suspicionOn}
                zone={{ from: BALANCE.suspicionWarnAt, className: styles.suspicionZone }}
              />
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

function RunningBreak({ view, brk }: { view: GameView; brk: LiveBreak }): React.JSX.Element {
  const short = useShortWindow()
  const partner = partnerOf(view)
  return (
    <div className={styles.breakWrap}>
      <section className={cx('card', styles.breakCard)}>
        <h2>{brk.kind === 'long' ? 'Long break' : 'Short break'}</h2>
        <CountdownRing
          progress={brk.elapsedSeconds / brk.plannedSeconds}
          color="var(--break)"
          size={short ? 200 : 240}
        >
          <span className={styles.clock}>{formatClock(brk.remainingSeconds)}</span>
          <span className="muted small">break</span>
        </CountdownRing>
        <div className={styles.napping}>
          {partner && <MonPortrait speciesId={partner.speciesId} size={84} mood="sleeping" />}
          <p className="muted">
            {partner ? `${monName(partner)} is napping too. ` : ''}Nothing is tracked right now.
            Stand up, stretch and look at something far away.
          </p>
        </div>
        <button className="btn" onClick={() => void act(window.nuggetmon.skipBreak())}>
          Skip break
        </button>
      </section>
    </div>
  )
}
