import { app, BrowserWindow, dialog, ipcMain, shell, type OpenDialogOptions } from 'electron'
import { copyFile } from 'fs/promises'
import { join } from 'path'
import { IPC } from '../shared/ipc'
import type { AppInfo, IpcResult, PickKind, SynthesizeResult, TtsSettings } from '../shared/types'
import type { AudioCppService } from './audiocpp'
import type { SettingsStore } from './settings'

interface IpcContext {
  store: SettingsStore
  service: AudioCppService
}

export function registerIpc({ store, service }: IpcContext): void {
  ipcMain.handle(IPC.settingsGet, () => store.bundle())

  ipcMain.handle(IPC.settingsSave, (_event, patch: Partial<TtsSettings>) => {
    if (!patch || typeof patch !== 'object') return store.bundle()
    return store.save(patch)
  })

  ipcMain.handle(IPC.dialogPick, async (event, kind: PickKind) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    const bundle = store.bundle()
    const options = dialogOptions(kind, bundle)
    const result = win
      ? await dialog.showOpenDialog(win, options)
      : await dialog.showOpenDialog(options)
    return result.canceled ? null : (result.filePaths[0] ?? null)
  })

  ipcMain.handle(IPC.cliDetect, () => service.detect(store.bundle().resolved.cliPath))

  ipcMain.handle(
    IPC.ttsSynthesize,
    async (_event, text: unknown): Promise<IpcResult<SynthesizeResult>> => {
      try {
        const bundle = store.bundle()
        const result = await service.synthesize(
          bundle.settings,
          bundle.resolved,
          String(text ?? '')
        )
        return { ok: true, data: result }
      } catch (error) {
        return { ok: false, error: error instanceof Error ? error.message : String(error) }
      }
    }
  )

  ipcMain.handle(IPC.ttsCancel, () => service.cancel())

  ipcMain.handle(
    IPC.ttsSaveAudio,
    async (event, id: unknown): Promise<IpcResult<string | null>> => {
      try {
        const file = typeof id === 'string' ? service.getAudioFile(id) : undefined
        if (!file) return { ok: false, error: '找不到这段音频，可能已被清理。' }

        const win = BrowserWindow.fromWebContents(event.sender)
        const defaultName = `tts-${new Date().toISOString().replace(/[:.]/g, '-')}.wav`
        const options = {
          title: '导出 WAV 音频',
          defaultPath: join(app.getPath('downloads'), defaultName),
          filters: [{ name: 'WAV 音频', extensions: ['wav'] }]
        }
        const result = win
          ? await dialog.showSaveDialog(win, options)
          : await dialog.showSaveDialog(options)

        if (result.canceled || !result.filePath) return { ok: true, data: null }
        await copyFile(file, result.filePath)
        return { ok: true, data: result.filePath }
      } catch (error) {
        return { ok: false, error: error instanceof Error ? error.message : String(error) }
      }
    }
  )

  ipcMain.handle(IPC.appInfo, (): AppInfo => {
    return {
      name: app.getName(),
      version: app.getVersion(),
      electron: process.versions.electron,
      platform: process.platform,
      arch: process.arch
    }
  })

  ipcMain.handle(IPC.openExternal, async (_event, url: unknown) => {
    if (typeof url !== 'string') return
    let parsed: URL
    try {
      parsed = new URL(url)
    } catch {
      return
    }
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return
    await shell.openExternal(parsed.toString())
  })
}

function dialogOptions(
  kind: PickKind,
  bundle: ReturnType<SettingsStore['bundle']>
): OpenDialogOptions {
  switch (kind) {
    case 'cli':
      return {
        title: '选择 audiocpp_cli',
        properties: ['openFile'],
        defaultPath: bundle.resolved.cliPath || undefined,
        filters:
          process.platform === 'win32'
            ? [
                { name: '可执行文件', extensions: ['exe'] },
                { name: '所有文件', extensions: ['*'] }
              ]
            : [{ name: '所有文件', extensions: ['*'] }]
      }
    case 'model':
      return {
        title: '选择模型目录',
        properties: ['openDirectory'],
        defaultPath: bundle.resolved.modelPath || undefined
      }
    case 'model-file':
      return {
        title: '选择模型文件',
        properties: ['openFile'],
        defaultPath: bundle.resolved.modelPath || undefined,
        filters: [
          { name: 'GGUF 模型', extensions: ['gguf'] },
          { name: '所有文件', extensions: ['*'] }
        ]
      }
    case 'voice':
      return {
        title: '选择参考音频',
        properties: ['openFile'],
        defaultPath: bundle.settings.voiceRef || undefined,
        filters: [{ name: 'WAV 音频', extensions: ['wav'] }]
      }
    case 'output':
      return {
        title: '选择输出目录',
        properties: ['openDirectory', 'createDirectory'],
        defaultPath: bundle.resolved.outputDir || undefined
      }
    default:
      return { properties: ['openFile'] }
  }
}
