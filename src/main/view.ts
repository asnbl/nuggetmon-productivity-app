import type { GameView, SaveData } from '@shared/types'
import { todaySummary } from './game/rules'
import type { SessionController } from './session/controller'

const RECENT_HISTORY = 20

/** Assembles the snapshot the renderer draws from. */
export function buildView(
  save: Readonly<SaveData>,
  live: ReturnType<SessionController['view']>,
  meta: { isDev: boolean; timeScale: number; now: number }
): GameView {
  return {
    nuggets: save.nuggets,
    mons: save.mons,
    partnerUid: save.partnerUid,
    discovered: save.discovered,
    caught: save.caught,
    discoveredAt: save.discoveredAt,
    allowlist: save.allowlist,
    settings: save.settings,
    stats: save.stats,
    recent: save.history.slice(0, RECENT_HISTORY),
    today: todaySummary(save.history, meta.now),
    session: live.session,
    break: live.break,
    lastResult: live.lastResult,
    isDev: meta.isDev,
    timeScale: meta.timeScale
  }
}
