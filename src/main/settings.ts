import { app } from 'electron'
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'fs'
import { delimiter, dirname, join, resolve } from 'path'
import type { ResolvedPaths, SettingsBundle, TtsSettings } from '../shared/types'

const SETTINGS_FILE = 'settings.json'
const CLI_NAME = process.platform === 'win32' ? 'audiocpp_cli.exe' : 'audiocpp_cli'
const CLI_ALIASES =
  process.platform === 'win32'
    ? ['audiocpp_cli.exe', 'audiocpp-cli.exe']
    : ['audiocpp_cli', 'audiocpp-cli']

export const DEFAULT_FAMILY = 'qwen3_tts'
const DEFAULT_VOICE_ID = 'vivian'

export function defaultSettings(): TtsSettings {
  return {
    cliPath: '',
    modelPath: '',
    family: DEFAULT_FAMILY,
    backend: 'best',
    threads: null,
    voiceRef: '',
    referenceText: '',
    voiceId: DEFAULT_VOICE_ID,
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
  return findBundledModel(family) ?? bundledModelDir(family)
}

/**
 * Auto-detect a bundled model when the user has not configured one, so a
 * pre-populated resources/models directory works out of the box. Accepts the
 * model either as a family folder (resources/models/qwen3_tts/), a family-named
 * folder, or a bare .gguf file under resources/models/.
 */
function findBundledModel(family: string): string | null {
  const root = join(bundledDir(), 'models')
  const preferred = bundledModelDir(family)

  // 1. Exact family folder, e.g. resources/models/qwen3_tts/
  if (isDirectory(preferred) && hasGguf(preferred)) return preferred

  let entries
  try {
    entries = readdirSync(root, { withFileTypes: true })
  } catch {
    return null
  }

  // 2. Folder whose name looks like the family, e.g. resources/models/qwen3-tts/
  const dir = entries.find(
    (entry) =>
      entry.isDirectory() && modelNameMatches(entry.name, family) && hasGguf(join(root, entry.name))
  )
  if (dir) return join(root, dir.name)

  const ggufs = entries.filter(
    (entry) => entry.isFile() && entry.name.toLowerCase().endsWith('.gguf')
  )

  // 3. A GGUF file whose name looks like the family, e.g. qwen3-tts-*.gguf
  const matched = ggufs.find((entry) => modelNameMatches(entry.name, family))
  if (matched) return join(root, matched.name)

  // 4. Only one model bundled → it must be the intended one.
  if (ggufs.length === 1) return join(root, ggufs[0].name)

  // 5. Keep the conventional path so the UI can show what is expected.
  return isDirectory(preferred) ? preferred : null
}

function normalizeName(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '')
}

/** Compare "qwen3_tts" with "qwen3-tts-12hz-1.7b...gguf" etc. */
function modelNameMatches(name: string, family: string): boolean {
  const target = normalizeName(family)
  if (!target) return false
  const candidate = normalizeName(name)
  if (candidate.includes(target)) return true
  // Also allow the base model name ("qwen3_tts" -> "qwen3") to match filenames
  // that omit the task suffix.
  const base = target.replace(/(tts|asr|audio)$/, '')
  return base.length >= 3 && candidate.includes(base)
}

function isDirectory(path: string): boolean {
  try {
    return statSync(path).isDirectory()
  } catch {
    return false
  }
}

function hasGguf(dir: string): boolean {
  try {
    return readdirSync(dir, { withFileTypes: true }).some(
      (entry) => entry.isFile() && entry.name.toLowerCase().endsWith('.gguf')
    )
  } catch {
    return false
  }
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
