import { BALANCE } from '@shared/balance'
import type {
  BreakKind,
  GiveUpReply,
  BreakState,
  LiveBreak,
  LiveSession,
  OverlayView,
  SessionOutcome,
  SessionResult,
  SessionState
} from '@shared/types'
import { secondsUntilHurt, secondsUntilNextHit } from '@shared/danger'
import { findMon, monName } from '@shared/mons'
import { clamp, formatClock } from '@shared/util'
import { classify, missesKeywords, type WindowSnapshot } from '../game/classify'
import { GameError } from '../game/errors'
import {
  beginBreak,
  beginSession,
  finishSession,
  giveUpOutcome,
  stakeFor,
  type UidFactory
} from '../game/rules'
import { advance } from '../game/session'
import type { SaveStore } from '../store/saveStore'
import type { WindowSource } from '../tracking/windowSource'

export type ProgressMode = 'none' | 'normal' | 'paused' | 'error'

/** Side effects the controller asks the app shell to perform. */
export interface ControllerHooks {
  /** Something visible changed. */
  changed(): void
  overlay(view: OverlayView | null): void
  progress(fraction: number, mode: ProgressMode): void
  notify(title: string, body: string, options?: { silent?: boolean }): void
  /** The partner just started losing HP: grab the user's attention. */
  escalated(): void
}

export interface ControllerDeps {
  store: SaveStore
  windows: WindowSource
  isSelf: (win: WindowSnapshot) => boolean
  system: { isLocked(): boolean; idleSeconds(): number }
  now: () => number
  makeUid: UidFactory
  /** Dev only: >1 makes sessions run faster than real time. */
  timeScale: number
  tickMs?: number
  hooks: ControllerHooks
}

/** How often to look at the foreground window. Quick enough to name the app you just opened. */
const TICK_MS = 500
/** Persist the running session this often (and immediately whenever HP changes). */
const PERSIST_EVERY_MS = 5000
const DIED_OVERLAY_MS = 5000
/** At most one warning notification per this many session seconds, so flicking doesn't spam. */
const WARNING_NOTICE_COOLDOWN = 30

/** The window in front at the last tick, as notifications and the overlay describe it. */
interface Foreground {
  app: string | null
  title: string | null
  /** The app is on the list, but this window's title misses its keywords. */
  keywordMiss: boolean
}

const NO_FOREGROUND: Foreground = { app: null, title: null, keywordMiss: false }

/**
 * Runs focus sessions and breaks: polls the foreground window twice a second, feeds it to
 * the pure session reducer, and turns the resulting events into saves, overlays and
 * notifications.
 */
export class SessionController {
  private session: SessionState | null = null
  private breakState: BreakState | null = null
  private lastResult: SessionResult | null = null
  private foreground: Foreground = NO_FOREGROUND
  private timer: ReturnType<typeof setInterval> | null = null
  private overlayTimer: ReturnType<typeof setTimeout> | null = null
  private lastTickAt = 0
  private ticking = false
  private lastPersistAt = 0
  private lastWarningNoticeAt = -Infinity
  private loggedWindowError = false

  constructor(private readonly deps: ControllerDeps) {}

  get isSessionActive(): boolean {
    return this.session !== null
  }

  /**
   * A session still in the save at launch means the app quit or crashed mid-session.
   * It counts as giving up, so force-quitting can't rescue a partner who is about to faint.
   */
  recoverInterruptedSession(): void {
    const active = this.deps.store.get().activeSession
    if (!active) return
    const outcome = giveUpOutcome(active) === 'cancelled' ? 'cancelled' : 'interrupted'
    const now = this.deps.now()
    const result = this.deps.store.update((d) =>
      finishSession(d, active, outcome, now, this.deps.makeUid)
    )
    this.lastResult = outcome === 'cancelled' ? null : result
  }

  startSession(minutes: unknown): void {
    if (this.session) throw new GameError('A session is already running.')
    const now = this.deps.now()
    const id = this.deps.makeUid()
    this.session = this.deps.store.update((d) => beginSession(d, minutes, now, id))
    this.breakState = null
    this.lastResult = null
    this.foreground = NO_FOREGROUND
    this.lastPersistAt = now
    this.lastWarningNoticeAt = -Infinity
    this.clearOverlayTimer()
    this.deps.hooks.overlay(null)
    this.deps.hooks.progress(0, 'normal')
    this.startLoop()
    this.deps.hooks.changed()
  }

  /**
   * Ends the session early. `onlyIfFree` is for the free Cancel button: the window it showed
   * may have closed while the click was on its way, and a paid give-up (which can kill) must
   * never happen without the player seeing the confirm first.
   */
  giveUp(onlyIfFree = false): GiveUpReply {
    if (!this.session) throw new GameError('There is no session to give up.')
    const outcome = giveUpOutcome(this.session)
    if (onlyIfFree && outcome !== 'cancelled') return 'needs-confirm'
    this.finish(outcome)
    return outcome
  }

  startBreak(kind: BreakKind): void {
    if (this.session) throw new GameError("You can't take a break during a focus session.")
    const now = this.deps.now()
    this.breakState = this.deps.store.update((d) => beginBreak(d, kind, now))
    this.lastResult = null
    this.deps.hooks.progress(0, 'normal')
    this.startLoop()
    this.deps.hooks.changed()
  }

  skipBreak(): void {
    if (!this.breakState) throw new GameError('There is no break to skip.')
    this.breakState = null
    this.deps.hooks.progress(0, 'none')
    this.stopLoopIfIdle()
    this.deps.hooks.changed()
  }

  dismissResult(): void {
    this.lastResult = null
    this.deps.hooks.changed()
  }

  /** Dev "reset save": drop everything in flight without applying any results. */
  abortWithoutResult(): void {
    this.session = null
    this.breakState = null
    this.lastResult = null
    this.clearOverlayTimer()
    this.deps.hooks.overlay(null)
    this.deps.hooks.progress(0, 'none')
    this.stopLoopIfIdle()
  }

  view(): {
    session: LiveSession | null
    break: LiveBreak | null
    lastResult: SessionResult | null
  } {
    const s = this.session
    const b = this.breakState
    return {
      session: s
        ? {
            ...s,
            remainingSeconds: Math.max(0, s.plannedSeconds - s.elapsedSeconds),
            stake: stakeFor(s.focusedSeconds),
            bonusIntact: !s.warned,
            freeCancelRemaining: Math.max(0, BALANCE.freeCancelSeconds - s.elapsedSeconds),
            currentApp: this.foreground.app,
            currentTitle: this.foreground.title,
            keywordMiss: this.foreground.keywordMiss
          }
        : null,
      break: b
        ? { ...b, remainingSeconds: Math.max(0, b.plannedSeconds - b.elapsedSeconds) }
        : null,
      lastResult: this.lastResult
    }
  }

  dispose(): void {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
    this.clearOverlayTimer()
  }

  // -------------------------------------------------------------------------------------

  private startLoop(): void {
    if (this.timer) return
    this.lastTickAt = this.deps.now()
    this.timer = setInterval(() => void this.tick(), this.deps.tickMs ?? TICK_MS)
  }

  private stopLoopIfIdle(): void {
    if (this.session || this.breakState || !this.timer) return
    clearInterval(this.timer)
    this.timer = null
  }

  private async tick(): Promise<void> {
    if (this.ticking) return
    this.ticking = true
    try {
      const now = this.deps.now()
      // Clamp real time so sleeping the laptop doesn't fast-forward the session.
      const realDt = clamp((now - this.lastTickAt) / 1000, 0, BALANCE.maxTickSeconds)
      this.lastTickAt = now
      const dt = realDt * this.deps.timeScale
      if (this.session) await this.tickSession(dt)
      if (this.breakState) this.tickBreak(dt)
      this.deps.hooks.changed()
    } catch (error) {
      console.error('[session] Tick failed', error)
    } finally {
      this.ticking = false
    }
  }

  private async tickSession(dt: number): Promise<void> {
    const id = this.session?.id
    let win: WindowSnapshot | undefined
    try {
      win = await this.deps.windows.active()
    } catch (error) {
      if (!this.loggedWindowError)
        console.error('[session] Could not read the active window', error)
      this.loggedWindowError = true
    }

    // The session may have ended (give up / reset) while we were waiting on the OS.
    const session = this.session
    if (!session || session.id !== id) return

    const { allowlist } = this.deps.store.get()
    let activity = classify(win, { allowlist, isSelf: this.deps.isSelf })
    const { system } = this.deps
    if (system.isLocked() || system.idleSeconds() >= BALANCE.idleNeutralSeconds)
      activity = 'neutral'
    this.foreground = {
      app: win?.appName ?? null,
      title: win?.title ?? null,
      keywordMiss: activity === 'off' && missesKeywords(win, allowlist)
    }

    const { state, events } = advance(session, { activity, dt })
    this.session = state

    let ended: SessionOutcome | null = null
    let hpChanged = false
    for (const event of events) {
      if (event.type === 'damaged') hpChanged = true
      else if (event.type === 'alert' && event.to === 'hurting') this.announceHurt(state)
      else if (event.type === 'alert' && event.to === 'warning') this.announceWarning(state)
      else if (event.type === 'partner-died') ended = 'failed'
      else if (event.type === 'completed') ended = 'completed'
    }
    if (ended) {
      this.finish(ended)
      return
    }

    if (hpChanged || this.deps.now() - this.lastPersistAt >= PERSIST_EVERY_MS) this.persist(state)

    this.deps.hooks.overlay(this.overlayView())
    const mode: ProgressMode =
      state.activity !== 'off'
        ? 'normal'
        : state.alert === 'hurting'
          ? 'error'
          : state.alert === 'warning'
            ? 'paused'
            : 'normal'
    this.deps.hooks.progress(state.elapsedSeconds / state.plannedSeconds, mode)
  }

  private tickBreak(dt: number): void {
    const b = this.breakState
    if (!b) return
    const elapsedSeconds = Math.min(b.plannedSeconds, b.elapsedSeconds + dt)
    if (elapsedSeconds >= b.plannedSeconds) {
      this.breakState = null
      this.deps.hooks.progress(0, 'none')
      this.deps.hooks.notify("Break's over!", 'Time to focus again. Your Nuggetmon is waiting.')
      this.stopLoopIfIdle()
      return
    }
    this.breakState = { ...b, elapsedSeconds }
    this.deps.hooks.progress(elapsedSeconds / b.plannedSeconds, 'normal')
  }

  private persist(state: SessionState): void {
    this.lastPersistAt = this.deps.now()
    this.deps.store.update((d) => {
      d.activeSession = state
      const mon = findMon(d, state.partnerUid)
      if (mon && mon.hp > state.partnerHp) mon.hp = state.partnerHp
    })
  }

  private finish(outcome: SessionOutcome): void {
    const session = this.session
    if (!session) return
    this.session = null
    const now = this.deps.now()
    const result = this.deps.store.update((d) =>
      finishSession(d, session, outcome, now, this.deps.makeUid, this.foreground.app)
    )
    this.lastResult = outcome === 'cancelled' ? null : result
    this.deps.hooks.progress(0, 'none')
    // The app that was open when the partner ran out of HP, as the Memorial will remember it.
    const culprit = outcome === 'failed' ? this.foreground.app : null

    if (result.died) {
      this.deps.hooks.overlay({
        kind: 'died',
        name: result.partner.name,
        speciesId: result.partner.speciesId,
        hp: 0,
        maxHp: result.maxHp,
        appName: culprit,
        keywordMiss: false,
        secondsToHurt: null,
        secondsToNextHit: null
      })
      this.clearOverlayTimer()
      this.overlayTimer = setTimeout(() => this.deps.hooks.overlay(null), DIED_OVERLAY_MS)
    } else {
      this.deps.hooks.overlay(null)
    }

    if (outcome === 'completed') {
      this.deps.hooks.notify(
        'Session complete!',
        `+${result.nuggetsEarned} nuggets. ${result.partner.name} is proud of you.`
      )
    } else if (outcome === 'failed') {
      this.deps.hooks.notify(
        `${result.partner.name} has left you...`,
        `${culprit ? `Lost to ${culprit}.` : 'Their HP ran out.'} The nuggets at stake were lost too.`
      )
    }

    this.stopLoopIfIdle()
    this.deps.hooks.changed()
  }

  private overlayView(): OverlayView | null {
    const s = this.session
    // Neutral time pauses the alert without ending it; the popup only shows while it applies.
    if (!s || s.alert === 'none' || s.activity !== 'off') return null
    const mon = findMon(this.deps.store.get(), s.partnerUid)
    return {
      kind: s.alert === 'hurting' ? 'hurting' : 'warning',
      name: mon ? monName(mon) : 'Your partner',
      speciesId: mon?.speciesId ?? 'nugget',
      hp: s.partnerHp,
      maxHp: mon?.maxHp ?? BALANCE.maxHp,
      appName: this.foreground.app,
      keywordMiss: this.foreground.keywordMiss,
      secondsToHurt: secondsUntilHurt(s),
      secondsToNextHit: secondsUntilNextHit(s)
    }
  }

  /**
   * The partner started watching you. The popup can't take focus, so for anyone who can't
   * see it (a screen reader, a fullscreen app) a quiet notification says the same thing.
   */
  private announceWarning(state: SessionState): void {
    if (state.elapsedSeconds - this.lastWarningNoticeAt < WARNING_NOTICE_COOLDOWN) return
    this.lastWarningNoticeAt = state.elapsedSeconds
    const mon = findMon(this.deps.store.get(), state.partnerUid)
    const name = mon ? monName(mon) : 'Your partner'
    const left = formatClock(secondsUntilHurt(state) ?? 0)
    this.deps.hooks.notify(
      `${name} is watching you!!`,
      `${this.offTaskReason()} HP loss in ${left}.`,
      { silent: true }
    )
  }

  /**
   * The partner just started losing HP. The popup is easy to miss in a fullscreen app or
   * with a screen reader, so also raise a system notification (which never takes focus).
   */
  private announceHurt(state: SessionState): void {
    this.deps.hooks.escalated()
    const mon = findMon(this.deps.store.get(), state.partnerUid)
    const name = mon ? monName(mon) : 'Your partner'
    this.deps.hooks.notify(`${name} is losing HP!`, `${this.offTaskReason()} Get back to work!`)
  }

  /** Why the window in front counts against you. */
  private offTaskReason(): string {
    const app = this.foreground.app ?? 'That app'
    return this.foreground.keywordMiss
      ? `This ${app} window doesn't match your keywords.`
      : `${app} isn't on your list.`
  }

  private clearOverlayTimer(): void {
    if (this.overlayTimer) clearTimeout(this.overlayTimer)
    this.overlayTimer = null
  }
}
