/**
 * Types shared by the main process, preload script and renderer.
 * Keep this module free of Electron/Node imports.
 */

export type Backend = 'best' | 'cpu' | 'cuda' | 'vulkan' | 'metal' | 'hip'

export type PickKind = 'cli' | 'model' | 'model-file' | 'voice' | 'output'

export interface TtsSettings {
  /** Path to audiocpp_cli(.exe). Empty = auto-detect. */
  cliPath: string
  /** Model directory passed to --model. Empty = default resources/models/<family>. */
  modelPath: string
  /** audio.cpp model family, e.g. qwen3_tts, cosyvoice3, pocket_tts. */
  family: string
  backend: Backend
  /** null = let audio.cpp decide. */
  threads: number | null
  /** Optional reference WAV for voice cloning. */
  voiceRef: string
  /** Transcript of the reference WAV, required by some clone models (e.g. Qwen3 Base). */
  referenceText: string
  /** Optional built-in voice id. */
  voiceId: string
  /** Extra CLI arguments, e.g. --request-option temperature=0.7 */
  extraArgs: string
  /** Where generated WAV files are stored. Empty = <userData>/outputs. */
  outputDir: string
  /** Hard timeout for one generation, in seconds. */
  timeoutSec: number
}

export interface ResolvedPaths {
  cliPath: string
  modelPath: string
  outputDir: string
}

export interface SettingsBundle {
  settings: TtsSettings
  resolved: ResolvedPaths
  /** True when the resolved CLI binary exists on disk. */
  cliExists: boolean
  /** True when the resolved model directory exists on disk. */
  modelExists: boolean
}

export interface GpuDevice {
  backend: string
  name: string
  description: string
  type: string
  memory?: {
    free_bytes?: number
    total_bytes?: number
  }
}

export interface DetectResult {
  cliPath: string
  exists: boolean
  ok: boolean
  devices: GpuDevice[]
  /** Raw stdout/stderr tail, useful when a custom build prints unexpected output. */
  detail: string
  error?: string
}

export interface SynthesizeResult {
  id: string
  /** Custom-protocol URL that the renderer can put into an <audio> element. */
  url: string
  filePath: string
  text: string
  family: string
  modelPath: string
  durationSec: number | null
  elapsedMs: number
  sizeBytes: number
  createdAt: string
}

export type IpcResult<T> = { ok: true; data: T } | { ok: false; error: string }

export type LogStream = 'stdout' | 'stderr' | 'system'

export interface LogEvent {
  jobId: string
  stream: LogStream
  line: string
  at: number
}

export type TtsState = 'idle' | 'running' | 'success' | 'error' | 'cancelled'

export interface StateEvent {
  state: TtsState
  jobId?: string
  message?: string
}

export interface AppInfo {
  name: string
  version: string
  electron: string
  platform: string
  arch: string
}

/** Shape of the API exposed on `window.api` by the preload script. */
export interface TtsApi {
  getSettings: () => Promise<SettingsBundle>
  saveSettings: (patch: Partial<TtsSettings>) => Promise<SettingsBundle>
  detect: () => Promise<DetectResult>
  synthesize: (text: string) => Promise<IpcResult<SynthesizeResult>>
  cancel: () => Promise<boolean>
  saveAudio: (id: string) => Promise<IpcResult<string | null>>
  pick: (kind: PickKind) => Promise<string | null>
  getAppInfo: () => Promise<AppInfo>
  openExternal: (url: string) => Promise<void>
  onLog: (callback: (event: LogEvent) => void) => () => void
  onState: (callback: (event: StateEvent) => void) => () => void
}
