import { app } from 'electron'
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'fs'
import { delimiter, dirname, join, resolve } from 'path'
import type { ResolvedPaths, SettingsBundle, TtsSettings } from '../shared/types'

const SETTINGS_FILE = 'settings.json'
const CLI_NAME = process.platform === 'win32' ? 'audiocpp_cli.exe' : 'audiocpp_cli'
const CLI_ALIASES =
  process.platform === 'win32'
    ? ['audiocpp_cli.exe', 'audiocpp-cli.exe']
    : ['audiocpp_cli', 'audiocpp-cli']

export const DEFAULT_FAMILY = 'qwen3_tts'

export function defaultSettings(): TtsSettings {
  return {
    cliPath: '',
    modelPath: '',
    family: DEFAULT_FAMILY,
    backend: 'best',
    threads: null,
    voiceRef: '',
    referenceText: '',
    voiceId: '',
    extraArgs: '',
    outputDir: '',
    timeoutSec: 600
  }
}

/** Folder that holds bundled native binaries/models. */
function bundledDir(): string {
  return app.isPackaged ? process.resourcesPath : join(app.getAppPath(), 'resources')
}

function bundledCliDir(): string {
  return join(bundledDir(), 'audiocpp')
}

function bundledModelDir(family: string): string {
  return join(bundledDir(), 'models', family || DEFAULT_FAMILY)
}

function pathCandidatesForCli(): string[] {
  const candidates: string[] = []
  const envPath = process.env.AUDIOCPP_CLI
  if (envPath) candidates.push(envPath)

  const envDir = process.env.AUDIOCPP_DIR
  if (envDir) CLI_ALIASES.forEach((name) => candidates.push(join(envDir, name)))

  CLI_ALIASES.forEach((name) => candidates.push(join(bundledCliDir(), name)))

  const searchPath = process.env.PATH || ''
  for (const dir of searchPath.split(delimiter)) {
    if (!dir) continue
    CLI_ALIASES.forEach((name) => candidates.push(join(dir, name)))
  }
  return candidates
}

/** Resolve the CLI path from a user setting, falling back to auto-detection. */
export function resolveCliPath(configured: string): string {
  const raw = configured.trim()
  if (raw) {
    const expanded = expandHome(raw)
    try {
      if (existsSync(expanded) && statSync(expanded).isDirectory()) {
        // A directory was configured: look for the binary inside it.
        for (const name of CLI_ALIASES) {
          const candidate = join(expanded, name)
          if (existsSync(candidate)) return candidate
        }
      }
    } catch {
      /* ignore */
    }
    return expanded
  }

  const found = pathCandidatesForCli().find((candidate) => isFile(candidate))
  return found ?? join(bundledCliDir(), CLI_NAME)
}

function isFile(path: string): boolean {
  try {
    return statSync(path).isFile()
  } catch {
    return false
  }
}

export function resolveModelPath(configured: string, family: string): string {
  const raw = configured.trim()
  if (raw) return expandHome(raw)
  return bundledModelDir(family)
}

export function resolveOutputDir(configured: string): string {
  const raw = configured.trim()
  if (raw) return expandHome(raw)
  return join(app.getPath('userData'), 'outputs')
}

function expandHome(value: string): string {
  if (value === '~') return app.getPath('home')
  if (value.startsWith('~/') || value.startsWith('~\\')) {
    return join(app.getPath('home'), value.slice(2))
  }
  return resolve(value)
}

export class SettingsStore {
  private settings: TtsSettings
  private readonly file: string

  constructor() {
    this.file = join(app.getPath('userData'), SETTINGS_FILE)
    this.settings = this.load()
  }

  private load(): TtsSettings {
    try {
      const parsed = JSON.parse(readFileSync(this.file, 'utf-8')) as Partial<TtsSettings>
      return sanitize({ ...defaultSettings(), ...parsed })
    } catch {
      return defaultSettings()
    }
  }

  get(): TtsSettings {
    return { ...this.settings }
  }

  bundle(): SettingsBundle {
    const settings = this.get()
    const resolved: ResolvedPaths = {
      cliPath: resolveCliPath(settings.cliPath),
      modelPath: resolveModelPath(settings.modelPath, settings.family),
      outputDir: resolveOutputDir(settings.outputDir)
    }
    return {
      settings,
      resolved,
      cliExists: isFile(resolved.cliPath),
      modelExists: Boolean(resolved.modelPath) && existsSync(resolved.modelPath)
    }
  }

  save(patch: Partial<TtsSettings>): SettingsBundle {
    this.settings = sanitize({ ...this.settings, ...patch })
    mkdirSync(dirname(this.file), { recursive: true })
    writeFileSync(this.file, JSON.stringify(this.settings, null, 2), 'utf-8')
    return this.bundle()
  }
}

function sanitize(settings: TtsSettings): TtsSettings {
  const threads =
    settings.threads === null || settings.threads === undefined
      ? null
      : Math.max(1, Math.min(256, Math.round(Number(settings.threads) || 0)))

  const timeout = Math.round(Number(settings.timeoutSec) || 600)

  return {
    cliPath: String(settings.cliPath ?? '').trim(),
    modelPath: String(settings.modelPath ?? '').trim(),
    family: String(settings.family ?? '').trim() || DEFAULT_FAMILY,
    backend: ['best', 'cpu', 'cuda', 'vulkan', 'metal', 'hip'].includes(settings.backend)
      ? settings.backend
      : 'best',
    threads,
    voiceRef: String(settings.voiceRef ?? '').trim(),
    referenceText: String(settings.referenceText ?? '').trim(),
    voiceId: String(settings.voiceId ?? '').trim(),
    extraArgs: String(settings.extraArgs ?? ''),
    outputDir: String(settings.outputDir ?? '').trim(),
    timeoutSec: Math.max(10, Math.min(3600, timeout))
  }
}
