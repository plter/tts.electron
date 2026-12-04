import { randomUUID } from 'crypto'
import { execFile, spawn, type ChildProcessByStdio } from 'child_process'
import type { Readable } from 'stream'
import { existsSync, mkdirSync, statSync } from 'fs'
import { join } from 'path'
import { IPC } from '../shared/ipc'
import type {
  DetectResult,
  GpuDevice,
  LogEvent,
  LogStream,
  ResolvedPaths,
  SynthesizeResult,
  TtsSettings
} from '../shared/types'
import { readWavDuration } from './wav'

const MAX_TEXT_LENGTH = 12000

type CliProcess = ChildProcessByStdio<null, Readable, Readable>

interface RunningJob {
  id: string
  child: CliProcess
  finished: boolean
  canceled: boolean
  cancelReason?: 'cancel' | 'timeout'
  timer?: NodeJS.Timeout
  stdoutTail: string
  stderrTail: string
}

type Emit = (channel: string, payload: unknown) => void

export class AudioCppService {
  private running: RunningJob | null = null
  /** id -> generated WAV file path, served through the tts-media: protocol. */
  private readonly audioFiles = new Map<string, string>()

  constructor(private readonly emit: Emit) {}

  isRunning(): boolean {
    return this.running !== null
  }

  getAudioFile(id: string): string | undefined {
    return this.audioFiles.get(id)
  }

  /** Run `audiocpp_cli --list-devices --json` to validate the install. */
  async detect(cliPath: string): Promise<DetectResult> {
    const result: DetectResult = {
      cliPath,
      exists: isFile(cliPath),
      ok: false,
      devices: [],
      detail: ''
    }

    if (!result.exists) {
      result.error = `未找到 audiocpp_cli：${cliPath}`
      return result
    }

    return new Promise<DetectResult>((resolve) => {
      execFile(
        cliPath,
        ['--list-devices', '--json'],
        { timeout: 20_000, windowsHide: true, maxBuffer: 8 * 1024 * 1024, encoding: 'utf-8' },
        (error, stdout, stderr) => {
          const out = String(stdout ?? '')
          const err = String(stderr ?? '')
          result.detail = tail(`${out}\n${err}`.trim(), 4000)

          // audio.cpp >= 0.9.7 prints JSON; older versions ignore --json and
          // print a human-readable device list instead.
          const parsed = parseDevicesJson(out) ?? parseDeviceListText(out)
          if (parsed) {
            result.devices = parsed
            result.ok = true
          } else if (error) {
            result.error = error.killed
              ? '检测超时：audiocpp_cli 20 秒内没有响应'
              : `无法运行 audiocpp_cli：${error.message}`
          } else {
            result.ok = true
            result.detail =
              tail(`${out}\n${err}`.trim(), 4000) || '命令执行成功，但没有返回设备列表'
          }
          resolve(result)
        }
      )
    })
  }

  async synthesize(
    settings: TtsSettings,
    resolved: ResolvedPaths,
    text: string
  ): Promise<SynthesizeResult> {
    if (this.running) {
      throw new Error('已有语音生成任务正在进行，请等待完成或先取消。')
    }

    const content = text.trim()
    if (!content) throw new Error('请输入要合成的文字。')
    if (content.length > MAX_TEXT_LENGTH) {
      throw new Error(`文本过长（${content.length} 字），最多支持 ${MAX_TEXT_LENGTH} 字。`)
    }

    if (!isFile(resolved.cliPath)) {
      throw new Error(
        `未找到 audiocpp_cli，请检查路径：${resolved.cliPath}\n` +
          '可在“设置”中选择二进制文件，或把 audiocpp_cli(.exe) 放到 resources/audiocpp/ 下。'
      )
    }
    if (!resolved.modelPath || !existsSync(resolved.modelPath)) {
      throw new Error(
        `未找到模型文件或目录：${resolved.modelPath || '(空)'}\n` +
          '请下载对应 GGUF 模型并在“设置”中填写模型文件或目录。'
      )
    }
    if (settings.voiceRef && !existsSync(settings.voiceRef)) {
      throw new Error(`参考音频不存在：${settings.voiceRef}`)
    }

    mkdirSync(resolved.outputDir, { recursive: true })
    const now = new Date()
    const stamp = now.toISOString().replace(/[:.]/g, '-')
    const filePath = join(resolved.outputDir, `tts-${stamp}-${randomUUID().slice(0, 8)}.wav`)

    const args = [
      '--task',
      'tts',
      '--family',
      settings.family,
      '--model',
      resolved.modelPath,
      '--text',
      content,
      '--out',
      filePath,
      '--backend',
      settings.backend
    ]
    if (settings.threads !== null) args.push('--threads', String(settings.threads))
    if (settings.voiceRef) args.push('--voice-ref', settings.voiceRef)
    if (settings.referenceText) args.push('--reference-text', settings.referenceText)
    if (settings.voiceId) args.push('--voice-id', settings.voiceId)
    args.push(...parseExtraArgs(settings.extraArgs))

    const job: RunningJob = {
      id: randomUUID(),
      child: spawn(resolved.cliPath, args, {
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
        env: { ...process.env }
      }) as CliProcess,
      finished: false,
      canceled: false,
      stdoutTail: '',
      stderrTail: ''
    }
    this.running = job
    this.emit(IPC.stateEvent, { state: 'running', jobId: job.id })

    const startedAt = Date.now()
    const timeoutMs = Math.max(10, settings.timeoutSec) * 1000
    job.timer = setTimeout(() => {
      if (job.finished || job.canceled) return
      job.canceled = true
      job.cancelReason = 'timeout'
      this.log(job, 'system', `超过 ${settings.timeoutSec} 秒未完成，已终止进程。`)
      killProcess(job.child)
    }, timeoutMs)

    let stdoutBuffer = ''
    let stderrBuffer = ''

    const consume = (stream: LogStream, chunk: string): void => {
      const buffer = (stream === 'stdout' ? stdoutBuffer : stderrBuffer) + chunk
      const lines = buffer.split(/\r?\n/)
      const rest = lines.pop() ?? ''
      if (stream === 'stdout') stdoutBuffer = rest
      else stderrBuffer = rest
      for (const line of lines) {
        if (!line.trim()) continue
        this.log(job, stream, line)
        if (stream === 'stdout') job.stdoutTail = tail(job.stdoutTail + line + '\n', 8000)
        else job.stderrTail = tail(job.stderrTail + line + '\n', 8000)
      }
    }

    job.child.stdout.setEncoding('utf-8')
    job.child.stderr.setEncoding('utf-8')
    job.child.stdout.on('data', (chunk: string) => consume('stdout', chunk))
    job.child.stderr.on('data', (chunk: string) => consume('stderr', chunk))

    return new Promise<SynthesizeResult>((resolve, reject) => {
      const finish = (error?: Error): void => {
        if (job.finished) return
        job.finished = true
        clearTimeout(job.timer)
        if (stdoutBuffer.trim()) this.log(job, 'stdout', stdoutBuffer.trim())
        if (stderrBuffer.trim()) this.log(job, 'stderr', stderrBuffer.trim())
        if (this.running === job) this.running = null

        if (error) {
          const state = job.canceled
            ? job.cancelReason === 'timeout'
              ? 'error'
              : 'cancelled'
            : 'error'
          this.emit(IPC.stateEvent, { state, jobId: job.id, message: error.message })
          reject(error)
          return
        }

        let size = 0
        try {
          size = statSync(filePath).size
        } catch {
          /* handled below */
        }
        if (size <= 0) {
          const message = 'audiocpp_cli 结束运行，但没有生成有效的 WAV 文件。'
          this.emit(IPC.stateEvent, { state: 'error', jobId: job.id, message })
          reject(new Error(message))
          return
        }

        this.rememberAudio(job.id, filePath)
        const result: SynthesizeResult = {
          id: job.id,
          url: `tts-media://audio/${job.id}`,
          filePath,
          text: content,
          family: settings.family,
          modelPath: resolved.modelPath,
          durationSec: readWavDuration(filePath),
          elapsedMs: Date.now() - startedAt,
          sizeBytes: size,
          createdAt: new Date().toISOString()
        }
        this.emit(IPC.stateEvent, { state: 'success', jobId: job.id })
        resolve(result)
      }

      job.child.on('error', (error) => {
        finish(
          new Error(`无法启动 audiocpp_cli：${error.message}\n请确认文件存在且具有可执行权限。`)
        )
      })

      job.child.on('close', (code) => {
        if (job.canceled) {
          finish(
            new Error(
              job.cancelReason === 'timeout'
                ? `生成超时（${settings.timeoutSec} 秒），任务已终止。`
                : '已取消本次生成。'
            )
          )
          return
        }
        if (code !== 0) {
          const detail = tail(job.stderrTail || job.stdoutTail, 3000)
          finish(
            new Error(`audiocpp_cli 退出码 ${code ?? '未知'}。` + (detail ? `\n\n${detail}` : ''))
          )
          return
        }
        finish()
      })
    })
  }

  cancel(): boolean {
    const job = this.running
    if (!job || job.canceled) return false
    job.canceled = true
    job.cancelReason = 'cancel'
    this.log(job, 'system', '正在终止生成进程…')
    killProcess(job.child)
    return true
  }

  dispose(): void {
    if (this.running && !this.running.finished) {
      this.running.canceled = true
      killProcess(this.running.child)
    }
  }

  private log(job: RunningJob, stream: LogStream, line: string): void {
    const event: LogEvent = {
      jobId: job.id,
      stream,
      line: line.slice(0, 4000),
      at: Date.now()
    }
    this.emit(IPC.logEvent, event)
  }

  private rememberAudio(id: string, filePath: string): void {
    this.audioFiles.set(id, filePath)
    while (this.audioFiles.size > 200) {
      const oldest = this.audioFiles.keys().next().value
      if (oldest === undefined) break
      this.audioFiles.delete(oldest)
    }
  }
}

export function parseExtraArgs(input: string): string[] {
  const args: string[] = []
  const pattern = /"([^"]*)"|'([^']*)'|([^\s]+)/g
  let match: RegExpExecArray | null
  while ((match = pattern.exec(input)) !== null) {
    const value = match[1] ?? match[2] ?? match[3]
    if (value) args.push(value)
  }
  return args
}

function parseDevicesJson(stdout: string): GpuDevice[] | null {
  const start = stdout.indexOf('{')
  const end = stdout.lastIndexOf('}')
  if (start < 0 || end <= start) return null
  try {
    const parsed = JSON.parse(stdout.slice(start, end + 1)) as { devices?: GpuDevice[] }
    if (!Array.isArray(parsed.devices)) return null
    return parsed.devices.map((device) => ({
      backend: String(device.backend ?? ''),
      name: String(device.name ?? ''),
      description: String(device.description ?? ''),
      type: String(device.type ?? ''),
      memory: device.memory
    }))
  } catch {
    return null
  }
}

/**
 * Parse the text output used by audio.cpp < 0.9.7:
 *   CPU:0 "11th Gen Intel(R) Core(TM) i5-1135G7 @ 2.40GHz" [CPU]
 */
function parseDeviceListText(stdout: string): GpuDevice[] | null {
  const devices: GpuDevice[] = []
  const pattern = /^([A-Za-z0-9_-]+):(\d+)\s+"([^"]*)"\s+\[([A-Za-z0-9_-]+)\]/gm
  let match: RegExpExecArray | null
  while ((match = pattern.exec(stdout)) !== null) {
    const backend = match[1].toLowerCase()
    const type = match[4].toLowerCase()
    devices.push({
      backend,
      name: `${match[1].toUpperCase()}${match[2]}`,
      description: match[3],
      type: type === 'cpu' ? 'cpu' : 'gpu'
    })
  }
  return devices.length > 0 ? devices : null
}

function isFile(path: string): boolean {
  try {
    return statSync(path).isFile()
  } catch {
    return false
  }
}

function killProcess(child: CliProcess): void {
  if (!child.pid || child.killed) return
  if (process.platform === 'win32') {
    // Kill the whole tree so helper threads/processes do not linger.
    spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true })
  } else {
    child.kill('SIGTERM')
  }
}

function tail(value: string, max: number): string {
  if (value.length <= max) return value
  return value.slice(value.length - max)
}
