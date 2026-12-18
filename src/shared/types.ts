export type Rarity = 'common' | 'rare' | 'epic' | 'legendary'

export interface Species {
  id: string
  name: string
  rarity: Rarity
  /** Path relative to the renderer root, e.g. `nuggetmon/kirby.png`. */
  image: string
  /** Drawn as pixel art on a 32×32 grid, so it's shown at whole-number zoom, never smoothed. */
  pixel?: true
}

/** One Nuggetmon the player owns. Duplicates of a species are separate instances. */
export interface OwnedMon {
  uid: string
  speciesId: string
  nickname: string | null
  hp: number
  maxHp: number
  obtainedAt: number
  sessionsCompleted: number
  /** Starts at 1. Completing sessions together earns XP, and each level adds max HP. */
  level: number
  /** XP earned toward the next level. Starts over at 0 on every level up, and stays 0 at the cap. */
  xp: number
  /** Focused time spent together in every session that wasn't cancelled, finished or not. */
  focusSeconds: number
  /**
   * When its daily partner bonus was last paid (ms), or null if never. It is ready again from
   * the next local midnight.
   */
  bonusClaimedAt: number | null
  /** Favourites are protected from being released. */
  favorite: boolean
  /** Set when the Nuggetmon dies. Death is permanent. */
  diedAt: number | null
  /** How it died, for the Memorial. Null while alive, and for deaths from older saves. */
  fate: MonFate | null
}

export interface MonFate {
  outcome: SessionOutcome
  /** The off-list app that was open when its HP ran out, if that is what killed it. */
  app: string | null
}

/** An app the player counts as productive. */
export interface AllowedApp {
  /** Stable identity: lower-cased executable path, falling back to the app name. */
  key: string
  name: string
  path: string | null
  /** Optional: only windows whose title contains one of these count (e.g. a browser on "docs"). */
  keywords: string[]
}

export interface Settings {
  focusMinutes: number
}

export interface Stats {
  totalFocusSeconds: number
  sessionsCompleted: number
  sessionsFailed: number
  sessionsAbandoned: number
  pulls: number
  nuggetsEarned: number
  /** Nuggetmon released back into the wild for nuggets. */
  released: number
}

/** What the foreground window means for the session right now. */
export type Activity = 'on' | 'off' | 'neutral'
/** How the partner is reacting. */
export type Alert = 'none' | 'warning' | 'hurting'

/** Live state of a focus session. Persisted so a crash can't erase it. */
export interface SessionState {
  id: string
  startedAt: number
  plannedSeconds: number
  /** Tracked session time (not wall clock): sleep/suspend doesn't count. */
  elapsedSeconds: number
  focusedSeconds: number
  offTaskSeconds: number
  suspicion: number
  /** Seconds spent in the hurt zone that haven't turned into a hit yet. */
  hurtSeconds: number
  partnerUid: string
  partnerHp: number
  hpLost: number
  /** True once the partner had to warn you; voids the perfect-focus bonus. */
  warned: boolean
  activity: Activity
  alert: Alert
}

export type SessionOutcome = 'completed' | 'failed' | 'gave-up' | 'cancelled' | 'interrupted'

export interface SessionRecord {
  id: string
  startedAt: number
  endedAt: number
  plannedSeconds: number
  elapsedSeconds: number
  focusedSeconds: number
  outcome: SessionOutcome
  nuggetsEarned: number
  partnerUid: string
  speciesId: string
  hpLost: number
}

export interface SaveData {
  version: 1
  createdAt: number
  nuggets: number
  mons: OwnedMon[]
  partnerUid: string | null
  /** Species ids ever obtained (the Nuggetdex). */
  discovered: string[]
  /**
   * Times each species was ever obtained, by species id: pulls, the starter and any Nugget that
   * wandered in. Releasing doesn't lower it. Its presence also marks a save that has been given
   * levels, so the one-off backfill from history never runs twice.
   */
  caught: Record<string, number>
  /**
   * When each species first entered the Nuggetdex, by species id (ms). Older saves only know it
   * for species still on hand, so an entry can be missing.
   */
  discoveredAt: Record<string, number>
  allowlist: AllowedApp[]
  settings: Settings
  stats: Stats
  /** Newest first. */
  history: SessionRecord[]
  activeSession: SessionState | null
}

export interface MonRef {
  uid: string
  name: string
  speciesId: string
}

export type PartnerBonusMiss = 'cooldown' | 'too-short'

/** Summary shown to the player after a session ends. */
export interface SessionResult {
  sessionId: string
  outcome: SessionOutcome
  plannedSeconds: number
  elapsedSeconds: number
  focusedSeconds: number
  /** Nuggets that had accumulated from on-task time. */
  stake: number
  bonus: number
  /** The partner had to warn you at least once, which voids the perfect-focus bonus. */
  warned: boolean
  /** The partner's daily bonus: 100 × its level, once a day per Nuggetmon. */
  partnerBonus: number
  /** Why a completed session didn't pay the partner bonus, or null. */
  partnerBonusMissed: PartnerBonusMiss | null
  /** stake + bonus + partnerBonus when completed, otherwise 0. */
  nuggetsEarned: number
  partner: MonRef
  /** Total HP lost: off-task damage plus any give-up penalty. */
  hpLost: number
  /** HP lost to off-task damage during the session. */
  hpLostOffTask: number
  /** HP taken for giving up (or quitting the app) after the free-cancel window. */
  giveUpPenalty: number
  /** HP recovered for completing the session (level-up healing is in `levelUpHealed`). */
  healed: number
  /** XP the partner actually gained: 0 unless completed, and 0 once it is at the level cap. */
  xpGained: number
  levelBefore: number
  levelAfter: number
  /** HP recovered from levelling up, on top of `healed`. */
  levelUpHealed: number
  hpAfter: number
  /** The partner's max HP after the session, including any level-up gains. */
  maxHp: number
  died: boolean
  /** Who took over after the partner died (or a Nugget that wandered in). */
  newPartner: (MonRef & { wanderedIn: boolean }) | null
}

export interface LiveSession extends SessionState {
  remainingSeconds: number
  stake: number
  bonusIntact: boolean
  freeCancelRemaining: number
  currentApp: string | null
  currentTitle: string | null
  /** Off task only because the title misses the keywords of an app that is on the list. */
  keywordMiss: boolean
}

/** Everything the renderer needs, pushed on every change. */
export interface GameView {
  nuggets: number
  mons: OwnedMon[]
  partnerUid: string | null
  discovered: string[]
  /** Times each species was ever obtained, by species id (see `SaveData.caught`). */
  caught: Record<string, number>
  /** When each species first entered the Nuggetdex (see `SaveData.discoveredAt`). */
  discoveredAt: Record<string, number>
  allowlist: AllowedApp[]
  settings: Settings
  stats: Stats
  recent: SessionRecord[]
  today: { focusSeconds: number; completed: number }
  session: LiveSession | null
  lastResult: SessionResult | null
  isDev: boolean
  timeScale: number
}

/** A running (or remembered) app the player can mark as productive. */
export interface AppCandidate {
  key: string
  name: string
  path: string | null
  titles: string[]
  /** data: URL of the app icon, when the OS gives us one. */
  icon: string | null
  running: boolean
}

export interface PullResult {
  mon: OwnedMon
  isNew: boolean
}

export type OverlayKind = 'warning' | 'hurting' | 'died'

export interface OverlayView {
  kind: OverlayKind
  name: string
  speciesId: string
  hp: number
  maxHp: number
  appName: string | null
  /** The app is on the list, but this window's title misses its keywords. */
  keywordMiss: boolean
  /** Warning only: off-task seconds left before HP loss starts. */
  secondsToHurt: number | null
  /** Hurting only: seconds until the next hit. */
  secondsToNextHit: number | null
}

export type CommandResult<T = void> = { ok: true; value: T } | { ok: false; error: string }

/**
 * How a give-up request ended. `needs-confirm`: it was sent as a free cancel, but the free
 * window had closed by the time it arrived, so nothing happened and the UI should ask first.
 */
export type GiveUpReply = 'cancelled' | 'gave-up' | 'needs-confirm'
