import type { Rarity, Settings } from './types'

/**
 * Every gameplay number lives here so the game can be re-tuned in one place.
 * Times are in seconds unless the name says otherwise.
 */
export const BALANCE = {
  /** Nuggets a brand-new player starts with (enough for one pull). */
  startingNuggets: 100,
  /** Cost of one capsule pull. */
  pullCost: 100,
  /** Most capsules one multi-pull can open at once. */
  maxMultiPull: 10,

  /** HP every Nuggetmon is born with. */
  maxHp: 100,

  /** Every `secondsPerDrop` on-task puts `nuggetsPerDrop` "at stake". 25 focused min = 500. */
  secondsPerDrop: 15,
  nuggetsPerDrop: 5,
  /** Extra share of the stake paid out if the partner never had to warn you. */
  perfectFocusBonus: 0.25,
  /**
   * Once a day, the first completed session with each Nuggetmon pays `partnerBonusPerLevel ×
   * its level` on top (Lv X = 1,000). It recharges at local midnight, and only a session with
   * at least `partnerBonusMinFocusMinutes` of focus counts, so one-minute sessions with the whole
   * team can't farm it.
   */
  partnerBonusPerLevel: 100,
  partnerBonusMinFocusMinutes: 10,
  /** HP the partner recovers when a session is completed. */
  healOnComplete: 20,

  /**
   * XP for finishing a session, on top of one XP per focused minute. Only completed sessions
   * earn XP, so a 25-minute session is worth 35 and slacking off never pays.
   */
  xpCompletionBonus: 10,
  /** XP needed to go from level L to L+1 is `xpPerLevel × L` (30, 60, 90…). */
  xpPerLevel: 30,
  /** Max HP gained on every level up. */
  hpPerLevel: 10,
  /** Extra max HP for reaching Lv X, so a maxed Nuggetmon tops out at a round 200. */
  maxLevelHpBonus: 10,
  /** Each level gained heals this share of the new max HP. */
  levelUpHealShare: 0.25,
  /** Highest level a Nuggetmon can reach, shown as "Lv X". About 40 25-minute sessions. */
  maxLevel: 10,

  /** Nuggets refunded for releasing a Nuggetmon, by rarity. A fraction of a pull, on purpose. */
  releaseNuggets: {
    common: 10,
    rare: 25,
    epic: 50,
    legendary: 100
  } satisfies Record<Rarity, number>,

  /**
   * Suspicion rises 1/s while off-task, falls 1/s while on-task and is frozen while
   * neutral. Crossing these thresholds escalates the partner's reaction.
   */
  suspicionWarnAt: 10,
  suspicionHurtAt: 20,
  /** While hurting: lose `damagePerHit` HP immediately, then again every `secondsPerHit`. */
  damagePerHit: 5,
  secondsPerHit: 5,

  /** Giving up within this window is a free cancel; afterwards it costs HP. */
  freeCancelSeconds: 30,
  giveUpDamage: 25,

  /** No keyboard/mouse input for this long counts as "away" (neutral, earns nothing). */
  idleNeutralSeconds: 300,
  /** Real time per tick is clamped to this so sleep/suspend can't burn a session. */
  maxTickSeconds: 5,

  minFocusMinutes: 1,
  maxFocusMinutes: 180,

  rarityWeights: { common: 60, rare: 28, epic: 10, legendary: 2 } satisfies Record<Rarity, number>,

  /** How many past sessions to keep in the save file. */
  historyLimit: 200
} as const

export const DEFAULT_SETTINGS: Settings = {
  focusMinutes: 25
}
