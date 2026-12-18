import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import { IPC, type NuggetmonApi } from '@shared/ipc'

function subscribe<T>(channel: string, listener: (value: T) => void): () => void {
  const handler = (_event: IpcRendererEvent, value: T): void => listener(value)
  ipcRenderer.on(channel, handler)
  return () => {
    ipcRenderer.removeListener(channel, handler)
  }
}

/** The only bridge between the sandboxed UI and the main process. */
const api: NuggetmonApi = {
  getState: () => ipcRenderer.invoke(IPC.getState),
  onState: (listener) => subscribe(IPC.stateChanged, listener),
  onOverlay: (listener) => subscribe(IPC.overlayChanged, listener),
  listApps: () => ipcRenderer.invoke(IPC.listApps),
  setAllowlist: (apps) => ipcRenderer.invoke(IPC.setAllowlist, apps),
  updateSettings: (patch) => ipcRenderer.invoke(IPC.updateSettings, patch),
  startSession: (minutes) => ipcRenderer.invoke(IPC.startSession, minutes),
  giveUp: (onlyIfFree) => ipcRenderer.invoke(IPC.giveUp, onlyIfFree === true),
  startBreak: (kind) => ipcRenderer.invoke(IPC.startBreak, kind),
  skipBreak: () => ipcRenderer.invoke(IPC.skipBreak),
  pull: () => ipcRenderer.invoke(IPC.pull),
  pullMany: (count) => ipcRenderer.invoke(IPC.pullMany, count),
  setPartner: (uid) => ipcRenderer.invoke(IPC.setPartner, uid),
  rename: (uid, nickname) => ipcRenderer.invoke(IPC.rename, uid, nickname),
  setFavorite: (uid, favorite) => ipcRenderer.invoke(IPC.setFavorite, uid, favorite),
  release: (uids) => ipcRenderer.invoke(IPC.release, uids),
  dismissResult: () => ipcRenderer.invoke(IPC.dismissResult)
}

contextBridge.exposeInMainWorld('nuggetmon', api)
