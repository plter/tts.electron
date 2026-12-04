import { app, BrowserWindow, protocol, shell } from 'electron'
import { createReadStream, existsSync, statSync } from 'fs'
import { join } from 'path'
import { Readable } from 'stream'
import { electronApp, is, optimizer } from '@electron-toolkit/utils'
import icon from '../../resources/icon.png?asset'
import { MEDIA_SCHEME } from '../shared/ipc'
import { AudioCppService } from './audiocpp'
import { registerIpc } from './ipc'
import { SettingsStore } from './settings'

protocol.registerSchemesAsPrivileged([
  {
    scheme: MEDIA_SCHEME,
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      stream: true
    }
  }
])

let mainWindow: BrowserWindow | null = null
let service: AudioCppService | null = null

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.focus()
  })

  app.whenReady().then(() => {
    electronApp.setAppUserModelId('com.plter.tts.electron')

    const store = new SettingsStore()
    service = new AudioCppService((channel, payload) => {
      for (const win of BrowserWindow.getAllWindows()) {
        if (!win.isDestroyed()) win.webContents.send(channel, payload)
      }
    })

    registerIpc({ store, service })
    registerMediaProtocol()

    app.on('browser-window-created', (_, window) => {
      optimizer.watchWindowShortcuts(window)
    })

    createWindow()

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  })
}

app.on('before-quit', () => {
  service?.dispose()
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1180,
    height: 800,
    minWidth: 960,
    minHeight: 640,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: '#0b0f14',
    title: 'TTS Electron',
    ...(process.platform === 'linux' ? { icon } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false
    }
  })

  mainWindow.on('ready-to-show', () => mainWindow?.show())

  mainWindow.on('closed', () => {
    mainWindow = null
  })

  mainWindow.webContents.setWindowOpenHandler((details) => {
    if (/^https?:\/\//i.test(details.url)) void shell.openExternal(details.url)
    return { action: 'deny' }
  })

  // The renderer is a single-page app; never navigate it away from its own URL.
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (url !== mainWindow?.webContents.getURL()) event.preventDefault()
  })

  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

/**
 * Serve generated WAV files through tts-media://audio/<id>.
 * Files are looked up in the in-memory registry, never from a user-supplied path.
 */
function registerMediaProtocol(): void {
  protocol.handle(MEDIA_SCHEME, (request) => {
    try {
      const url = new URL(request.url)
      const id = decodeURIComponent(url.pathname.replace(/^\//, ''))
      const file = url.hostname === 'audio' && id ? service?.getAudioFile(id) : undefined
      if (!file || !existsSync(file)) {
        return new Response('Audio not found', { status: 404 })
      }
      return serveAudioFile(file, request)
    } catch {
      return new Response('Bad request', { status: 400 })
    }
  })
}

/**
 * Serve a WAV file with byte-range support so <audio> can seek.
 */
function serveAudioFile(filePath: string, request: Request): Response {
  const size = statSync(filePath).size
  const headers: Record<string, string> = {
    'Content-Type': 'audio/wav',
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'no-cache'
  }

  const range = request.headers.get('range')
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range.trim())
    if (match) {
      const hasStart = match[1] !== ''
      const hasEnd = match[2] !== ''
      let start = hasStart ? Number(match[1]) : 0
      let end = hasEnd ? Number(match[2]) : size - 1

      if (!hasStart && hasEnd) {
        // Suffix range: bytes=-500 -> last 500 bytes.
        const suffix = Math.min(size, Number(match[2]))
        start = size - suffix
        end = size - 1
      }

      if (Number.isNaN(start) || Number.isNaN(end) || start < 0 || start >= size || start > end) {
        return new Response(null, {
          status: 416,
          headers: { 'Content-Range': `bytes */${size}` }
        })
      }

      end = Math.min(end, size - 1)
      const stream = createReadStream(filePath, { start, end })
      return new Response(Readable.toWeb(stream) as unknown as ReadableStream, {
        status: 206,
        headers: {
          ...headers,
          'Content-Range': `bytes ${start}-${end}/${size}`,
          'Content-Length': String(end - start + 1)
        }
      })
    }
  }

  return new Response(Readable.toWeb(createReadStream(filePath)) as unknown as ReadableStream, {
    status: 200,
    headers: { ...headers, 'Content-Length': String(size) }
  })
}
