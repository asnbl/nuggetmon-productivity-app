import { useEffect, useRef, useState } from 'react'
import { BALANCE } from '@shared/balance'
import { STARTER_SPECIES_ID } from '@shared/roster'
import {
  dangerCountdown,
  secondsUntilCalm,
  secondsUntilHurt,
  secondsUntilNextHit
} from '@shared/danger'
import { findMon, isAlive, monName } from '@shared/mons'
import type { BreakKind, GameView, LiveBreak, LiveSession, OwnedMon, Settings } from '@shared/types'
import { formatClock, formatDuration, plural } from '@shared/util'
import { AppPicker } from '../components/AppPicker'
import { Blocks } from '../components/Blocks'
import { Coins } from '../components/Coins'
import { CountdownRing } from '../components/CountdownRing'
import { HpBar } from '../components/HpBar'
import { LevelBadge } from '../components/LevelBadge'
import { Modal } from '../components/Modal'
import { MonPortrait, type PortraitMood } from '../components/MonPortrait'
import { PartnerPicker } from '../components/PartnerPicker'
import { cx, giveUpIsFatal, healthiestSpare, partnerOf, secondsOffTaskToFaint } from '../lib/game'
import { act, showToast } from '../lib/toast'
import { useShortWindow, useTinyWindow } from '../lib/useMediaQuery'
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
  // A break that just ended (or was cut short) changes what the partner says on setup.
  const [hadBreak, setHadBreak] = useState(!!view.break)
  const [afterBreak, setAfterBreak] = useState(false)
  if (!!view.break !== hadBreak) {
    setHadBreak(!!view.break)
    setAfterBreak(!view.break && !view.session)
  }
  if (view.session && afterBreak) setAfterBreak(false)

  if (view.session) return <RunningSession view={view} session={view.session} />
  if (view.break) return <RunningBreak view={view} brk={view.break} />
  return <SessionSetup view={view} afterBreak={afterBreak} />
}

/**
 * Screen changes (Start, Skip, Cancel, a result closing) unmount the control that had focus,
 * dropping it to <body>. Each screen catches it on a hidden heading instead, so keyboard and
 * screen-reader users land at the top of the new screen.
 */
function useCatchFocus(): React.RefObject<HTMLHeadingElement | null> {
  const ref = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    if (document.activeElement === document.body) ref.current?.focus({ preventScroll: true })
  }, [])
  return ref
}

// ---------------------------------------------------------------------------------------
// Before a session
// ---------------------------------------------------------------------------------------

const PRESETS: Record<Mode, number[]> = { focus: [15, 25, 50], short: [5, 10], long: [15, 30] }

function SessionSetup({
  view,
  afterBreak
}: {
  view: GameView
  afterBreak: boolean
}): React.JSX.Element {
  const [mode, setMode] = useState<Mode>('focus')
  const [starting, setStarting] = useState(false)
  const [picking, setPicking] = useState(false)
  const headingRef = useCatchFocus()
  // The setup card is short enough to stay roomy until the very smallest windows.
  const tiny = useTinyWindow()
  const tabs = useTabs(MODE_IDS, mode, setMode)
  const current = MODES.find((m) => m.id === mode)!
  const saved = view.settings[current.setting]
  const isBreak = mode !== 'focus'
  const limits = isBreak
    ? { min: BALANCE.minBreakMinutes, max: BALANCE.maxBreakMinutes }
    : { min: BALANCE.minFocusMinutes, max: BALANCE.maxFocusMinutes }

  const clampMinutes = (value: number): number =>
    Math.round(Math.min(limits.max, Math.max(limits.min, value)))

  // What's being typed in the Custom box, before it's saved. While there is a draft, the
  // whole card (Custom lit, Start label, earn line, Start itself) follows it, so the screen
  // never shows one length and starts another.
  const [draft, setDraft] = useState<string | null>(null)
  const [draftFor, setDraftFor] = useState(`${mode}-${saved}`)
  if (draftFor !== `${mode}-${saved}`) {
    setDraftFor(`${mode}-${saved}`)
    setDraft(null)
  }
  const typed = draft !== null && draft.trim() !== '' ? Number(draft) : NaN
  const drafting = Number.isFinite(typed)
  const minutes = drafting ? clampMinutes(typed) : saved
  const custom = drafting || !PRESETS[mode].includes(saved)

  const partner = partnerOf(view)
  const fragile = !!partner && giveUpIsFatal(partner.hp)
  const maxStake = Math.floor((minutes * 60) / BALANCE.secondsPerDrop) * BALANCE.nuggetsPerDrop
  const maxBonus = Math.round(maxStake * BALANCE.perfectFocusBonus)
  const heal = partner ? Math.min(BALANCE.healOnComplete, partner.maxHp - partner.hp) : 0
  const note = partnerChangeNote(view, partner)
  const needsApps = view.allowlist.length === 0

  const blockers: string[] = []
  if (!isBreak && needsApps) blockers.push('Tick an app on the right →')
  if (!isBreak && !partner) blockers.push('Choose a partner Nuggetmon.')
  const canStart = blockers.length === 0 && !starting

  /** Saves a length, saying so when it had to be clamped or rounded to fit. */
  const saveMinutes = async (value: number): Promise<boolean> => {
    const next = clampMinutes(value)
    if (!Number.isFinite(next)) return false
    if (next !== value) {
      showToast(
        `${isBreak ? 'Breaks' : 'Focus sessions'} are ${limits.min}–${limits.max} whole minutes. Set to ${next}.`
      )
    }
    if (next === saved) {
      setDraft(null)
      return true
    }
    const result = await act(window.nuggetmon.updateSettings({ [current.setting]: next }))
    if (!result.ok) setDraft(null)
    return result.ok
  }

  const start = async (): Promise<void> => {
    if (starting) return
    // Say why instead of doing nothing (the button explains it too, but a shortcut can't).
    if (!canStart) {
      if (blockers[0]) showToast(blockers[0].replace(' →', ''))
      return
    }
    setStarting(true)
    try {
      if (drafting && !(await saveMinutes(typed))) return
      if (isBreak) await act(window.nuggetmon.startBreak(mode))
      else await act(window.nuggetmon.startSession(minutes))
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
      void start()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  return (
    <div className={styles.setup}>
      <h2 className="sr-only" tabIndex={-1} ref={headingRef} data-catch-focus>
        Set up a session
      </h2>
      <section className={cx('card', styles.timerCard)}>
        <div className={styles.hero}>
          {partner ? (
            <>
              <MonPortrait
                speciesId={partner.speciesId}
                size={tiny ? 88 : 136}
                mood={isBreak ? 'sleeping' : fragile ? 'worried' : 'happy'}
              />
              <div className={styles.heroInfo}>
                {/* Always two lines tall, so a longer line never resizes the card. */}
                <div className={styles.speechSlot}>
                  {/* After a death, the new partner explains the hand-over in its own voice. */}
                  <p
                    className={styles.heroSpeech}
                    data-testid={note && !isBreak ? 'partner-note' : undefined}
                  >
                    {(!isBreak && note) ||
                      partnerLine({ isBreak, fragile, afterBreak, minutes, hasApps: !needsApps })}
                  </p>
                </div>
                <div className={styles.heroName}>
                  <span className={styles.heroTitle}>
                    <h2 data-testid="partner-name">{monName(partner)}</h2>
                    <LevelBadge level={partner.level} />
                  </span>
                  <button
                    className="btn btn-small"
                    onClick={() => setPicking(true)}
                    aria-label={`Change partner (${monName(partner)})`}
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
            {PRESETS[mode].map((preset) => {
              const active = !custom && preset === saved
              return (
                <button
                  key={preset}
                  className={cx(styles.segment, active && styles.segmentActive)}
                  aria-pressed={active}
                  onClick={() => void saveMinutes(preset)}
                >
                  {preset} min
                </button>
              )
            })}
            <MinutesInput
              text={draft ?? (custom ? String(saved) : '')}
              custom={custom}
              limits={limits}
              onChange={setDraft}
              onCommit={() => {
                if (drafting) void saveMinutes(typed)
                else setDraft(null)
              }}
            />
          </div>

          {/* Focus and break copy share the slot, so switching tabs doesn't resize the card. */}
          <div className={styles.slot}>
            <p className={cx(styles.earn, isBreak && styles.hidden)}>
              Earn <Coins amount={maxStake} size="sm" /> · +{maxBonus} for perfect focus
              {heal > 0 && <> · +{heal}&nbsp;HP</>}
            </p>
            <p className={cx(styles.earn, !isBreak && styles.hidden)}>
              Nothing is tracked. Rest your eyes.
            </p>
          </div>

          <div className={styles.startRow}>
            <button
              className="btn btn-primary btn-big"
              onClick={() => void start()}
              aria-disabled={!canStart}
              aria-describedby={blockers.length > 0 ? 'start-blockers' : undefined}
              aria-keyshortcuts="Control+Enter"
              title="Ctrl+Enter"
              data-testid="start-button"
            >
              Start {minutes} min {isBreak ? 'break' : 'focus'} <span aria-hidden="true">→</span>
            </button>
            {/* The speech bubble already says what's missing, so the list is only read out,
                unless there's no partner to say it. */}
            {blockers.length > 0 && (
              <div className={partner ? 'sr-only' : styles.blockers} id="start-blockers">
                {blockers.map((b) => (
                  <p key={b} className="small">
                    {b}
                  </p>
                ))}
              </div>
            )}
          </div>

          {/* Breaks track nothing, so the slot is just left empty (it keeps its height). */}
          <RulesLine hidden={isBreak} />
        </div>
      </section>

      <section className={cx('card', styles.appsCard, needsApps && styles.appsNeeded)}>
        <h2>Productive apps</h2>
        {/* Browsers' tab filter is offered on the row itself ("+ Title filter"). */}
        <p className="muted small">
          Everything else makes {partner ? monName(partner) : 'your partner'} suspicious.
        </p>
        <AppPicker allowlist={view.allowlist} />
      </section>

      <p className={styles.today}>
        Today: <strong>{formatDuration(view.today.focusSeconds)}</strong> focused ·{' '}
        <strong>{view.today.completed}</strong> session{view.today.completed === 1 ? '' : 's'}{' '}
        completed
      </p>

      {picking && <PartnerPicker view={view} onClose={() => setPicking(false)} />}
    </div>
  )
}

/** What the partner says on the setup screen. */
function partnerLine({
  isBreak,
  fragile,
  afterBreak,
  minutes,
  hasApps
}: {
  isBreak: boolean
  fragile: boolean
  afterBreak: boolean
  minutes: number
  hasApps: boolean
}): string {
  if (isBreak) return 'Break time? I could use a nap.'
  if (!hasApps) return 'Tick your work apps on the right →'
  if (fragile) return "I'm not feeling great… please don't wander off."
  if (afterBreak) return "Break's over! Ready for another round?"
  return `Ready when you are! ${plural(minutes, 'minute')}?`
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
 * number itself otherwise. Arrow keys step it; Enter or leaving the field saves it. The text
 * lives in the setup card, so the rest of the card can follow it while you type.
 */
function MinutesInput({
  text,
  custom,
  limits,
  onChange,
  onCommit
}: {
  text: string
  custom: boolean
  limits: { min: number; max: number }
  onChange: (text: string) => void
  onCommit: () => void
}): React.JSX.Element {
  return (
    <label className={cx(styles.segment, styles.custom, custom && styles.segmentActive)}>
      <input
        className={styles.customInput}
        type="number"
        min={limits.min}
        max={limits.max}
        step={1}
        placeholder="Custom"
        value={text}
        onChange={(e) => onChange(e.target.value)}
        onBlur={onCommit}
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
 * The accountability rules on one quiet line, built from BALANCE so the copy can never drift
 * from the game. The give-up cost is shown once a session runs. `hidden` keeps its space while
 * a break tab is showing.
 */
function RulesLine({ hidden }: { hidden: boolean }): React.JSX.Element {
  // Non-breaking spaces keep each number on the same line as its unit.
  const sec = (n: number): string => `${n}\u00a0s`
  return (
    <div className={cx(styles.rules, hidden && styles.hidden)} data-testid="rules">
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
  const headingRef = useCatchFocus()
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
  // Only read inside the confirm, which only opens once giving up costs HP. (Main can send
  // it back even while this snapshot still says "free", so it doesn't check `free`.)
  const fatal = giveUpIsFatal(session.partnerHp)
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
  // Suspicion left over from a slip changes what the next one costs, so say so plainly. The
  // headline already names the partner where it matters, so the detail doesn't repeat it.
  const lingerLine =
    session.suspicion >= BALANCE.suspicionHurtAt
      ? 'Still furious: slip now and you lose HP straight away.'
      : session.suspicion >= BALANCE.suspicionWarnAt
        ? 'Still suspicious: slip now and you get warned at once.'
        : `${name} is calming down.`
  // An allowed app whose window misses its title filter is off task too, but for a different
  // reason than an app that isn't listed at all.
  const why = session.keywordMiss
    ? `This ${app} window doesn't match your keywords.`
    : `${app} isn't on your list.`
  const detail: Record<Status, string> = {
    starting: `Checking which app is in front. ${name} is on watch.`,
    on: lingering ? lingerLine : (session.currentApp ?? ''),
    neutral:
      "You're in Nuggetmon, on the taskbar or away. This time doesn't earn nuggets, and it doesn't hurt.",
    off: `${why} ${name} noticed…`,
    warning: `${why} Get back before it hurts.`,
    hurting: `${app} is costing HP. Hurry back!`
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

  const suspicionLevel =
    session.suspicion <= 0
      ? 'Calm'
      : session.suspicion >= BALANCE.suspicionHurtAt
        ? 'Furious'
        : session.suspicion >= BALANCE.suspicionWarnAt
          ? 'Watching'
          : 'Uneasy'
  // Back at work the level still reads high for a while; say it's on its way down, so it
  // doesn't feel like being told off for coming back.
  const suspicionTrend = lingering ? ' · calming' : ''
  // Only for screen readers: on screen the status box already shows the one countdown.
  const calmNote = lingering ? ` · calm in ${formatClock(toCalm)}` : ''
  // Never the ticking clock: only the status, and what a slip would cost right now.
  const announcement = lingering ? `${headline.on}. ${lingerLine}` : headline[status]

  /**
   * `onlyIfFree` is the Cancel button's request: if the free window closed while the click was
   * on its way, main sends back `needs-confirm` and the confirm opens instead of HP being lost.
   */
  const giveUp = async (onlyIfFree: boolean): Promise<void> => {
    setConfirming(false)
    const result = await act(window.nuggetmon.giveUp(onlyIfFree))
    if (!result.ok) return
    if (result.value === 'needs-confirm') setConfirming(true)
    // A free cancel goes straight back to setup with no result screen, so acknowledge it.
    else if (result.value === 'cancelled') showToast('Session cancelled. No HP lost.')
  }
  // The stake keeps growing while the confirm is open, so it's quoted as "so far".
  const stakeLost =
    session.stake > 0
      ? ` The ${plural(session.stake, 'nugget')} at stake so far will be lost too.`
      : ''
  const costId = 'give-up-cost'

  return (
    <div className={styles.running}>
      <h2 className="sr-only" tabIndex={-1} ref={headingRef} data-catch-focus>
        Focus session
      </h2>
      {/* The session: how long is left, what it's worth, and the way out with its price. */}
      <section className={cx('card', styles.ringCard)}>
        <CountdownRing progress={progress} color={STATUS_COLOR[status]} size={short ? 200 : 260}>
          <span className={styles.clock} data-testid="session-clock">
            {formatClock(session.remainingSeconds)}
          </span>
          <span className="muted small">of {formatClock(session.plannedSeconds)} focus</span>
        </CountdownRing>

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

        {/* Stays quiet even once it costs HP: the confirm dialog carries the weight. The price
            sits right under it, so the countdown and what follows it are read together. */}
        <div className={styles.quit}>
          <button
            className={cx('btn btn-quiet', styles.giveUp, !free && styles.giveUpCosts)}
            onClick={() => (free ? void giveUp(true) : setConfirming(true))}
            aria-describedby={costId}
            data-testid="give-up"
          >
            {free ? 'Cancel session' : 'Give up…'}
          </button>
          <p className={styles.quitCost} id={costId} data-testid="give-up-cost">
            {free ? (
              <>
                Free for <strong>{formatClock(session.freeCancelRemaining)}</strong> · then −
                {BALANCE.giveUpDamage}
                {' '}HP
              </>
            ) : (
              <>
                Costs {BALANCE.giveUpDamage}
                {' '}HP
              </>
            )}
          </p>
        </div>
      </section>

      {/* The partner: how it feels about what you're doing, in its own words, and its health. */}
      <section className={cx('card', styles.partnerCard)}>
        {/* Announce status changes (never the ticking clock); losing HP interrupts. */}
        <p className="sr-only" role="status">
          {status === 'hurting' ? '' : announcement}
        </p>
        <p className="sr-only" aria-live="assertive">
          {status === 'hurting' ? `${headline.hurting} ${detail.hurting}` : ''}
        </p>

        <div className={styles.watch}>
          <MonPortrait
            speciesId={partner?.speciesId ?? 'nugget'}
            size={short ? 104 : 136}
            mood={mood}
          />
          <div className={styles.watchInfo}>
            <div
              className={cx(styles.statusSpeech, styles[`status_${status}`])}
              data-testid="session-status"
            >
              <strong className={styles.statusHead}>{headline[status]}</strong>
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
            <span className={styles.bigNameRow}>
              <h2 className={styles.bigName}>{name}</h2>
              {partner && <LevelBadge level={partner.level} />}
            </span>
          </div>
        </div>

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
                {suspicionTrend}
              </span>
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
              {stakeLost}
            </p>
          ) : (
            <p className="muted">
              {name} will lose {BALANCE.giveUpDamage} HP ({hpNow} →{' '}
              {Math.max(0, hpNow - BALANCE.giveUpDamage)}).{stakeLost}
            </p>
          )}
          <div className={styles.modalActions}>
            <button className="btn btn-primary" onClick={() => setConfirming(false)} autoFocus>
              Keep going
            </button>
            {/* The title already names who is lost; a name here could be too long to fit. */}
            <button className="btn btn-danger" onClick={() => void giveUp(false)}>
              {fatal ? 'Give up anyway' : 'Give up'}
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
  const headingRef = useCatchFocus()
  const short = useShortWindow()
  const partner = partnerOf(view)
  const focusMinutes = view.settings.focusMinutes
  // The way forward from a break is the next focus session, so offer it right here.
  const canFocus = !!partner && view.allowlist.length > 0
  return (
    <div className={styles.breakWrap}>
      <section className={cx('card', styles.breakCard)}>
        <h2 tabIndex={-1} ref={headingRef} data-catch-focus>
          {brk.kind === 'long' ? 'Long break' : 'Short break'}
        </h2>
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
        <div className={styles.breakActions}>
          {canFocus && (
            <button
              className="btn btn-primary"
              onClick={() => void act(window.nuggetmon.startSession(focusMinutes))}
              data-testid="break-start-focus"
            >
              Start {focusMinutes} min focus <span aria-hidden="true">→</span>
            </button>
          )}
          <button
            className={cx('btn', canFocus && 'btn-quiet')}
            onClick={() => void act(window.nuggetmon.skipBreak())}
          >
            {canFocus ? 'End break' : 'Back to focus'}
          </button>
        </div>
      </section>
    </div>
  )
}
