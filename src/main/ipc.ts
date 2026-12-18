import { ipcMain } from 'electron'
import { IPC } from '@shared/ipc'
import type {
  AllowedApp,
  AppCandidate,
  BreakKind,
  CommandResult,
  GameView,
  Settings
} from '@shared/types'
import { MAX_NICKNAME_LENGTH, parseKeywords } from '@shared/util'
import { GameError } from './game/errors'
import { pull, pullMany, type Rng } from './game/gacha'
import {
  MAX_RELEASE_BATCH,
  releaseMons,
  renameMon,
  setAllowlist,
  setFavorite,
  setPartner,
  updateSettings
} from './game/rules'
import type { SessionController } from './session/controller'
import type { SaveStore } from './store/saveStore'

export interface IpcDeps {
  store: SaveStore
  controller: SessionController
  getView(): GameView
  listApps(): Promise<AppCandidate[]>
  now(): number
  makeUid(): string
  rng: Rng
}

/** Runs a command and turns expected failures into a message the UI can show. */
function run<T>(fn: () => T): CommandResult<T> {
  try {
    return { ok: true, value: fn() }
  } catch (error) {
    if (error instanceof GameError) return { ok: false, error: error.message }
    console.error('[ipc] Command failed', error)
    return { ok: false, error: 'Something went wrong. Please try again.' }
  }
}

function requireString(value: unknown, what: string, maxLength: number): string {
  if (typeof value !== 'string' || value.length > maxLength) throw new GameError(`Invalid ${what}.`)
  return value
}

/** Uids are short; anything longer than this can't be one. */
const MAX_UID_LENGTH = 100

function parseUids(value: unknown): string[] {
  if (!Array.isArray(value)) throw new GameError('Invalid selection.')
  if (value.length > MAX_RELEASE_BATCH) {
    throw new GameError(`You can release up to ${MAX_RELEASE_BATCH} Nuggetmon at a time.`)
  }
  return value.map((uid) => requireString(uid, 'Nuggetmon', MAX_UID_LENGTH))
}

function parseAllowlist(value: unknown): AllowedApp[] {
  if (!Array.isArray(value)) throw new GameError('Invalid app list.')
  return value.map((item): AllowedApp => {
    if (typeof item !== 'object' || item === null) throw new GameError('Invalid app list.')
    const { key, name, path, keywords } = item as Record<string, unknown>
    const appKey = requireString(key, 'app', 1024).trim().toLowerCase()
    if (!appKey) throw new GameError('Invalid app list.')
    const appName = requireString(name, 'app name', 200).trim() || appKey
    if (path !== null && path !== undefined && typeof path !== 'string') {
      throw new GameError('Invalid app list.')
    }
    const words = Array.isArray(keywords)
      ? keywords.filter((k): k is string => typeof k === 'string').join(',')
      : ''
    return { key: appKey, name: appName, path: path ?? null, keywords: parseKeywords(words) }
  })
}

function parseSettingsPatch(value: unknown): Partial<Settings> {
  if (typeof value !== 'object' || value === null) throw new GameError('Invalid settings.')
  const raw = value as Record<string, unknown>
  const patch: Partial<Settings> = {}
  for (const key of ['focusMinutes', 'shortBreakMinutes', 'longBreakMinutes'] as const) {
    if (raw[key] !== undefined) patch[key] = raw[key] as number // range-checked by updateSettings
  }
  return patch
}

export function registerIpc(deps: IpcDeps): void {
  const { store, controller } = deps

  ipcMain.handle(IPC.getState, () => deps.getView())

  ipcMain.handle(IPC.listApps, () => deps.listApps())

  ipcMain.handle(IPC.setAllowlist, (_e, apps: unknown) =>
    run(() => {
      const parsed = parseAllowlist(apps)
      store.update((d) => setAllowlist(d, parsed))
    })
  )

  ipcMain.handle(IPC.updateSettings, (_e, patch: unknown) =>
    run(() => {
      const parsed = parseSettingsPatch(patch)
      store.update((d) => updateSettings(d, parsed))
    })
  )

  ipcMain.handle(IPC.startSession, (_e, minutes: unknown) =>
    run(() => controller.startSession(minutes))
  )

  ipcMain.handle(IPC.giveUp, (_e, onlyIfFree: unknown) =>
    run(() => controller.giveUp(onlyIfFree === true))
  )

  ipcMain.handle(IPC.startBreak, (_e, kind: unknown) =>
    run(() => {
      if (kind !== 'short' && kind !== 'long') throw new GameError('Unknown break type.')
      controller.startBreak(kind as BreakKind)
    })
  )

  ipcMain.handle(IPC.skipBreak, () => run(() => controller.skipBreak()))

  ipcMain.handle(IPC.pull, () =>
    run(() => store.update((d) => pull(d, deps.rng, deps.now(), deps.makeUid())))
  )

  ipcMain.handle(IPC.pullMany, (_e, count: unknown) =>
    run(() => {
      if (typeof count !== 'number') throw new GameError('Invalid number of capsules.')
      return store.update((d) => pullMany(d, count, deps.rng, deps.now(), deps.makeUid))
    })
  )

  ipcMain.handle(IPC.setPartner, (_e, uid: unknown) =>
    run(() => {
      const id = requireString(uid, 'Nuggetmon', MAX_UID_LENGTH)
      store.update((d) => setPartner(d, id))
    })
  )

  ipcMain.handle(IPC.rename, (_e, uid: unknown, nickname: unknown) =>
    run(() => {
      const id = requireString(uid, 'Nuggetmon', MAX_UID_LENGTH)
      const name = requireString(nickname, 'nickname', MAX_NICKNAME_LENGTH * 4)
      store.update((d) => renameMon(d, id, name))
    })
  )

  ipcMain.handle(IPC.setFavorite, (_e, uid: unknown, favorite: unknown) =>
    run(() => {
      const id = requireString(uid, 'Nuggetmon', MAX_UID_LENGTH)
      if (typeof favorite !== 'boolean') throw new GameError('Invalid favourite.')
      store.update((d) => setFavorite(d, id, favorite))
    })
  )

  ipcMain.handle(IPC.release, (_e, uids: unknown) =>
    run(() => {
      const ids = parseUids(uids)
      return store.update((d) => releaseMons(d, ids))
    })
  )

  ipcMain.handle(IPC.dismissResult, () => run(() => controller.dismissResult()))
}
