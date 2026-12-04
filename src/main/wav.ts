import { closeSync, openSync, readSync, statSync } from 'fs'

/**
 * Read the duration of a PCM WAV file from its RIFF header.
 * Returns null for files we cannot parse (e.g. compressed WAV).
 */
export function readWavDuration(filePath: string): number | null {
  let fd: number | undefined
  try {
    const size = statSync(filePath).size
    const length = Math.min(size, 256 * 1024)
    const buffer = Buffer.alloc(length)
    fd = openSync(filePath, 'r')
    readSync(fd, buffer, 0, length, 0)

    if (buffer.toString('ascii', 0, 4) !== 'RIFF' || buffer.toString('ascii', 8, 12) !== 'WAVE') {
      return null
    }

    let offset = 12
    let byteRate = 0
    let dataSize = 0

    while (offset + 8 <= length) {
      const id = buffer.toString('ascii', offset, offset + 4)
      const chunkSize = buffer.readUInt32LE(offset + 4)
      const body = offset + 8

      if (id === 'fmt ' && body + 12 <= length) {
        byteRate = buffer.readUInt32LE(body + 8)
      } else if (id === 'data') {
        // A streaming WAV may declare 0/0xFFFFFFFF; fall back to the real file size.
        dataSize = chunkSize > 0 && chunkSize !== 0xffffffff ? chunkSize : size - body
        if (byteRate > 0) break
      }

      offset = body + chunkSize + (chunkSize % 2)
      if (chunkSize === 0) break
    }

    if (!byteRate || !dataSize) return null
    return dataSize / byteRate
  } catch {
    return null
  } finally {
    if (fd !== undefined) closeSync(fd)
  }
}
