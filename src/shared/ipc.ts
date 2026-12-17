import type {
  AllowedApp,
  AppCandidate,
  BreakKind,
  CommandResult,
  GameView,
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
  giveUp(): Promise<CommandResult>
  startBreak(kind: BreakKind): Promise<CommandResult>
  skipBreak(): Promise<CommandResult>
  pull(): Promise<CommandResult<PullResult>>
  pullMany(count: number): Promise<CommandResult<PullResult[]>>
  setPartner(uid: string): Promise<CommandResult>
  rename(uid: string, nickname: string): Promise<CommandResult>
  dismissResult(): Promise<CommandResult>
}
