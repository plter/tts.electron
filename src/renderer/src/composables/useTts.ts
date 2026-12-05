import { computed, ref } from 'vue'
import type {
  AppInfo,
  DetectResult,
  LogEvent,
  PickKind,
  SettingsBundle,
  SynthesizeResult,
  TtsSettings,
  TtsState
} from '../../../shared/types'

export const MAX_TEXT_LENGTH = 12000

const bundle = ref<SettingsBundle | null>(null)
const appInfo = ref<AppInfo | null>(null)
const detectResult = ref<DetectResult | null>(null)
const detecting = ref(false)
const state = ref<TtsState>('idle')
const error = ref('')
const notice = ref('')
const current = ref<SynthesizeResult | null>(null)
const history = ref<SynthesizeResult[]>([])
const logs = ref<LogEvent[]>([])
const elapsedMs = ref(0)

let ticker: ReturnType<typeof setInterval> | null = null
let initialized = false
let noticeTimer: ReturnType<typeof setTimeout> | null = null

const busy = computed(() => state.value === 'running')
const ready = computed(() => Boolean(bundle.value?.cliExists) && Boolean(bundle.value?.modelExists))
const statusLabel = computed(() => {
  if (state.value === 'running') return '正在合成'
  if (!ready.value) return '待配置'
  if (state.value === 'error') return '生成失败'
  if (state.value === 'cancelled') return '已取消'
  return '已就绪'
})

export function useTts(): {
  bundle: typeof bundle
  appInfo: typeof appInfo
  detectResult: typeof detectResult
  detecting: typeof detecting
  state: typeof state
  error: typeof error
  notice: typeof notice
  current: typeof current
  history: typeof history
  logs: typeof logs
  elapsedMs: typeof elapsedMs
  busy: typeof busy
  ready: typeof ready
  statusLabel: typeof statusLabel
  loadSettings: () => Promise<void>
  saveSettings: (patch: Partial<TtsSettings>) => Promise<void>
  pick: (kind: PickKind) => Promise<string | null>
  runDetect: () => Promise<void>
  generate: (text: string) => Promise<void>
  cancel: () => Promise<void>
  saveCurrent: () => Promise<void>
  selectHistory: (item: SynthesizeResult) => void
  clearHistory: () => void
  clearLogs: () => void
  openDocs: () => void
  openModels: () => void
} {
  return {
    bundle,
    appInfo,
    detectResult,
    detecting,
    state,
    error,
    notice,
    current,
    history,
    logs,
    elapsedMs,
    busy,
    ready,
    statusLabel,
    loadSettings,
    saveSettings,
    pick,
    runDetect,
    generate,
    cancel,
    saveCurrent,
    selectHistory,
    clearHistory,
    clearLogs,
    openDocs,
    openModels
  }
}

export async function initTts(): Promise<void> {
  if (initialized) return
  initialized = true

  window.api.onLog((event) => {
    logs.value.push(event)
    if (logs.value.length > 400) logs.value.splice(0, logs.value.length - 400)
  })

  window.api.onState((event) => {
    state.value = event.state
    if (event.state === 'running') {
      startTicker()
    } else {
      stopTicker()
    }
    if (event.state === 'error' && event.message) {
      error.value = event.message
    }
  })

  window.api.getAppInfo().then((info) => {
    appInfo.value = info
  })

  await loadSettings()
}

async function loadSettings(): Promise<void> {
  try {
    bundle.value = await window.api.getSettings()
    if (bundle.value.cliExists) {
      await runDetect()
    }
  } catch (err) {
    error.value = err instanceof Error ? err.message : String(err)
  }
}

async function saveSettings(patch: Partial<TtsSettings>): Promise<void> {
  const cliChanged = patch.cliPath !== undefined
  bundle.value = await window.api.saveSettings(patch)
  if (!busy.value) {
    state.value = 'idle'
    error.value = ''
  }
  if (!bundle.value.cliExists) {
    detectResult.value = null
  } else if (cliChanged || !detectResult.value) {
    await runDetect()
  }
}

async function pick(kind: PickKind): Promise<string | null> {
  return window.api.pick(kind)
}

async function runDetect(): Promise<void> {
  if (detecting.value) return
  detecting.value = true
  try {
    detectResult.value = await window.api.detect()
  } catch (err) {
    detectResult.value = {
      cliPath: bundle.value?.resolved.cliPath ?? '',
      exists: false,
      ok: false,
      devices: [],
      detail: '',
      error: err instanceof Error ? err.message : String(err)
    }
  } finally {
    detecting.value = false
  }
}

async function generate(text: string): Promise<void> {
  if (busy.value) return
  const content = text.trim()
  if (!content) {
    error.value = '请输入要合成的文字。'
    return
  }
  if (!ready.value) {
    error.value = '请先在设置中配置 audiocpp_cli 和模型目录。'
    return
  }

  error.value = ''
  notice.value = ''
  state.value = 'running'
  elapsedMs.value = 0
  startTicker()

  try {
    const result = await window.api.synthesize(content)
    if (!result.ok) {
      if (isCancelled() || result.error.startsWith('已取消')) {
        state.value = 'cancelled'
        return
      }
      error.value = result.error
      state.value = 'error'
      return
    }
    current.value = result.data
    history.value = [result.data, ...history.value].slice(0, 12)
    state.value = 'success'
  } catch (err) {
    error.value = err instanceof Error ? err.message : String(err)
    state.value = 'error'
  } finally {
    stopTicker()
  }
}

async function cancel(): Promise<void> {
  await window.api.cancel()
}

async function saveCurrent(): Promise<void> {
  if (!current.value) return
  const result = await window.api.saveAudio(current.value.id)
  if (!result.ok) {
    error.value = result.error
    return
  }
  if (result.data) showNotice(`已导出到 ${result.data}`)
}

function isCancelled(): boolean {
  const currentState: TtsState = state.value
  return currentState === 'cancelled'
}

function selectHistory(item: SynthesizeResult): void {
  current.value = item
  error.value = ''
}

function clearHistory(): void {
  history.value = []
}

function clearLogs(): void {
  logs.value = []
}

function openDocs(): void {
  window.api.openExternal('https://github.com/0xShug0/audio.cpp')
}

function openModels(): void {
  window.api.openExternal('https://modelscope.cn/models/audio-cpp/audio.cpp-gguf')
}

function startTicker(): void {
  stopTicker()
  const start = Date.now()
  ticker = setInterval(() => {
    elapsedMs.value = Date.now() - start
  }, 250)
}

function stopTicker(): void {
  if (ticker) {
    clearInterval(ticker)
    ticker = null
  }
}

function showNotice(message: string): void {
  notice.value = message
  if (noticeTimer) clearTimeout(noticeTimer)
  noticeTimer = setTimeout(() => {
    notice.value = ''
  }, 5000)
}
