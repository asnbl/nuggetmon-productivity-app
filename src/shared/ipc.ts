import type {
  AllowedApp,
  AppCandidate,
  BreakKind,
  CommandResult,
  GameView,
  GiveUpReply,
  OverlayView,
  PullResult,
  Settings
} from './types'

/** Every IPC channel between main, preload and renderer. */
export const IPC = {
  getState: 'state:get',
  stateChanged: 'state:changed',
  overlayChanged: 'overlay:changed',
  listApps: 'apps:list',
  setAllowlist: 'allowlist:set',
  updateSettings: 'settings:update',
  startSession: 'session:start',
  giveUp: 'session:give-up',
  startBreak: 'break:start',
  skipBreak: 'break:skip',
  pull: 'gacha:pull',
  pullMany: 'gacha:pull-many',
  setPartner: 'mon:set-partner',
  rename: 'mon:rename',
  setFavorite: 'mon:set-favorite',
  release: 'mon:release',
  dismissResult: 'result:dismiss'
} as const

/** The API the preload script exposes to renderers as `window.nuggetmon`. */
export interface NuggetmonApi {
  getState(): Promise<GameView>
  onState(listener: (view: GameView) => void): () => void
  onOverlay(listener: (view: OverlayView | null) => void): () => void
  listApps(): Promise<AppCandidate[]>
  setAllowlist(apps: AllowedApp[]): Promise<CommandResult>
  updateSettings(patch: Partial<Settings>): Promise<CommandResult>
  startSession(minutes: number): Promise<CommandResult>
  /** `onlyIfFree`: cancel only if it's still free; otherwise resolve to `needs-confirm`. */
  giveUp(onlyIfFree?: boolean): Promise<CommandResult<GiveUpReply>>
  startBreak(kind: BreakKind): Promise<CommandResult>
  skipBreak(): Promise<CommandResult>
  pull(): Promise<CommandResult<PullResult>>
  pullMany(count: number): Promise<CommandResult<PullResult[]>>
  setPartner(uid: string): Promise<CommandResult>
  rename(uid: string, nickname: string): Promise<CommandResult>
  setFavorite(uid: string, favorite: boolean): Promise<CommandResult>
  /** Releases every listed Nuggetmon or none of them. Resolves to the nuggets gained. */
  release(uids: string[]): Promise<CommandResult<number>>
  dismissResult(): Promise<CommandResult>
}
