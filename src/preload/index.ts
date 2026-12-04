import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import { IPC } from '../shared/ipc'
import type { LogEvent, PickKind, StateEvent, TtsApi, TtsSettings } from '../shared/types'

function subscribe<T>(channel: string, callback: (payload: T) => void): () => void {
  const listener = (_event: IpcRendererEvent, payload: T): void => callback(payload)
  ipcRenderer.on(channel, listener)
  return () => {
    ipcRenderer.removeListener(channel, listener)
  }
}

const api: TtsApi = {
  getSettings: () => ipcRenderer.invoke(IPC.settingsGet),
  saveSettings: (patch: Partial<TtsSettings>) => ipcRenderer.invoke(IPC.settingsSave, patch),
  detect: () => ipcRenderer.invoke(IPC.cliDetect),
  synthesize: (text: string) => ipcRenderer.invoke(IPC.ttsSynthesize, text),
  cancel: () => ipcRenderer.invoke(IPC.ttsCancel),
  saveAudio: (id: string) => ipcRenderer.invoke(IPC.ttsSaveAudio, id),
  pick: (kind: PickKind) => ipcRenderer.invoke(IPC.dialogPick, kind),
  getAppInfo: () => ipcRenderer.invoke(IPC.appInfo),
  openExternal: (url: string) => ipcRenderer.invoke(IPC.openExternal, url),
  onLog: (callback: (event: LogEvent) => void) => subscribe(IPC.logEvent, callback),
  onState: (callback: (event: StateEvent) => void) => subscribe(IPC.stateEvent, callback)
}

if (process.contextIsolated) {
  try {
    contextBridge.exposeInMainWorld('api', api)
  } catch (error) {
    console.error(error)
  }
} else {
  // @ts-ignore (defined in index.d.ts)
  window.api = api
}
