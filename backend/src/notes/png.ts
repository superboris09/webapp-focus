import { deflateSync, inflateSync } from 'node:zlib'

import { THUMB_MAX_SIDE } from './domain.js'
import { ImageLimitError, MAX_IMAGE_BYTES, boundsAreAllowed, pngRawByteLimit } from './image-limits.js'

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

const PAPER = [0xef, 0xe6, 0xd6, 0xff]
const INK = [0x22, 0x1c, 0x16, 0xff]
const CLAY = [0x8c, 0x3b, 0x22, 0xff]

/** 5×7 glyphs. Each number is one row, low five bits left to right. Unknown characters become a box. */
const FONT: Record<string, readonly number[]> = {
  ' ': [0, 0, 0, 0, 0, 0, 0],
  '!': [0x04, 0x04, 0x04, 0x04, 0x04, 0x00, 0x04],
  '"': [0x0a, 0x0a, 0x0a, 0x00, 0x00, 0x00, 0x00],
  '#': [0x0a, 0x0a, 0x1f, 0x0a, 0x1f, 0x0a, 0x0a],
  '%': [0x19, 0x1a, 0x02, 0x04, 0x08, 0x0b, 0x13],
  "'": [0x04, 0x04, 0x08, 0x00, 0x00, 0x00, 0x00],
  '(': [0x02, 0x04, 0x08, 0x08, 0x08, 0x04, 0x02],
  ')': [0x08, 0x04, 0x02, 0x02, 0x02, 0x04, 0x08],
  '*': [0x00, 0x0a, 0x04, 0x1f, 0x04, 0x0a, 0x00],
  '+': [0x00, 0x04, 0x04, 0x1f, 0x04, 0x04, 0x00],
  ',': [0x00, 0x00, 0x00, 0x00, 0x04, 0x04, 0x08],
  '-': [0x00, 0x00, 0x00, 0x1f, 0x00, 0x00, 0x00],
  '.': [0x00, 0x00, 0x00, 0x00, 0x00, 0x0c, 0x0c],
  '/': [0x01, 0x02, 0x04, 0x08, 0x10, 0x00, 0x00],
  '0': [0x0e, 0x11, 0x13, 0x15, 0x19, 0x11, 0x0e],
  '1': [0x04, 0x0c, 0x04, 0x04, 0x04, 0x04, 0x0e],
  '2': [0x0e, 0x11, 0x01, 0x06, 0x08, 0x10, 0x1f],
  '3': [0x0e, 0x11, 0x01, 0x06, 0x01, 0x11, 0x0e],
  '4': [0x02, 0x06, 0x0a, 0x12, 0x1f, 0x02, 0x02],
  '5': [0x1f, 0x10, 0x1e, 0x01, 0x01, 0x11, 0x0e],
  '6': [0x06, 0x08, 0x10, 0x1e, 0x11, 0x11, 0x0e],
  '7': [0x1f, 0x01, 0x02, 0x04, 0x08, 0x08, 0x08],
  '8': [0x0e, 0x11, 0x11, 0x0e, 0x11, 0x11, 0x0e],
  '9': [0x0e, 0x11, 0x11, 0x0f, 0x01, 0x02, 0x0c],
  ':': [0x00, 0x0c, 0x0c, 0x00, 0x0c, 0x0c, 0x00],
  '?': [0x0e, 0x11, 0x01, 0x02, 0x04, 0x00, 0x04],
  A: [0x0e, 0x11, 0x11, 0x1f, 0x11, 0x11, 0x11],
  B: [0x1e, 0x11, 0x11, 0x1e, 0x11, 0x11, 0x1e],
  C: [0x0e, 0x11, 0x10, 0x10, 0x10, 0x11, 0x0e],
  D: [0x1e, 0x11, 0x11, 0x11, 0x11, 0x11, 0x1e],
  E: [0x1f, 0x10, 0x10, 0x1e, 0x10, 0x10, 0x1f],
  F: [0x1f, 0x10, 0x10, 0x1e, 0x10, 0x10, 0x10],
  G: [0x0e, 0x11, 0x10, 0x17, 0x11, 0x11, 0x0f],
  H: [0x11, 0x11, 0x11, 0x1f, 0x11, 0x11, 0x11],
  I: [0x0e, 0x04, 0x04, 0x04, 0x04, 0x04, 0x0e],
  J: [0x01, 0x01, 0x01, 0x01, 0x11, 0x11, 0x0e],
  K: [0x11, 0x12, 0x14, 0x18, 0x14, 0x12, 0x11],
  L: [0x10, 0x10, 0x10, 0x10, 0x10, 0x10, 0x1f],
  M: [0x11, 0x1b, 0x15, 0x15, 0x11, 0x11, 0x11],
  N: [0x11, 0x19, 0x15, 0x13, 0x11, 0x11, 0x11],
  O: [0x0e, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0e],
  P: [0x1e, 0x11, 0x11, 0x1e, 0x10, 0x10, 0x10],
  Q: [0x0e, 0x11, 0x11, 0x11, 0x15, 0x12, 0x0d],
  R: [0x1e, 0x11, 0x11, 0x1e, 0x14, 0x12, 0x11],
  S: [0x0e, 0x11, 0x10, 0x0e, 0x01, 0x11, 0x0e],
  T: [0x1f, 0x04, 0x04, 0x04, 0x04, 0x04, 0x04],
  U: [0x11, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0e],
  V: [0x11, 0x11, 0x11, 0x11, 0x11, 0x0a, 0x04],
  W: [0x11, 0x11, 0x11, 0x15, 0x15, 0x1b, 0x11],
  X: [0x11, 0x11, 0x0a, 0x04, 0x0a, 0x11, 0x11],
  Y: [0x11, 0x11, 0x0a, 0x04, 0x04, 0x04, 0x04],
  Z: [0x1f, 0x01, 0x02, 0x04, 0x08, 0x10, 0x1f],
}

export function encodePng(width: number, height: number, rgba: Uint8Array): Buffer {
  if (rgba.length !== width * height * 4) {
    throw new Error('png buffer has the wrong size')
  }
  const raw = Buffer.alloc(height * (1 + width * 4))
  for (let y = 0; y < height; y += 1) {
    const row = y * (1 + width * 4)
    raw[row] = 0
    Buffer.from(rgba.buffer, rgba.byteOffset + y * width * 4, width * 4).copy(raw, row + 1)
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8
  ihdr[9] = 6
  ihdr[10] = 0
  ihdr[11] = 0
  ihdr[12] = 0
  return Buffer.concat([SIGNATURE, chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))])
}

export function decodePng(bytes: Buffer): { width: number; height: number; rgba: Uint8Array } {
  if (bytes.length > MAX_IMAGE_BYTES) throw new ImageLimitError()
  if (bytes.length < 8 || !bytes.subarray(0, 8).equals(SIGNATURE)) {
    throw new Error('not a png')
  }
  let width = 0
  let height = 0
  let bitDepth = 0
  let colorType = 0
  let interlace = 0
  const idat: Buffer[] = []
  let palette = Buffer.alloc(0)
  let offset = 8
  while (offset + 8 <= bytes.length) {
    const length = bytes.readUInt32BE(offset)
    const type = bytes.toString('ascii', offset + 4, offset + 8)
    const start = offset + 8
    const end = start + length
    if (end + 4 > bytes.length) throw new Error('truncated png chunk')
    const data = bytes.subarray(start, end)
    if (type === 'IHDR') {
      width = data.readUInt32BE(0)
      height = data.readUInt32BE(4)
      bitDepth = data[8] ?? 0
      colorType = data[9] ?? 0
      interlace = data[12] ?? 0
    } else if (type === 'PLTE') {
      palette = Buffer.from(data)
    } else if (type === 'IDAT') {
      idat.push(Buffer.from(data))
    } else if (type === 'IEND') {
      break
    }
    offset = end + 4
  }
  if (width < 1 || height < 1 || bitDepth !== 8 || interlace !== 0) {
    throw new Error('unsupported png encoding')
  }
  if (!boundsAreAllowed(width, height)) throw new ImageLimitError()
  const bpp = bytesPerPixel(colorType)
  const rawLimit = pngRawByteLimit(width, height, bpp)
  let inflated: Buffer
  try {
    inflated = inflateSync(Buffer.concat(idat), { maxOutputLength: rawLimit })
  } catch (error) {
    if (isInflateCap(error)) throw new ImageLimitError()
    throw error
  }
  if (inflated.length > rawLimit) throw new ImageLimitError()
  const stride = width * bpp
  const rgba = new Uint8Array(width * height * 4)
  let previous = Buffer.alloc(stride)
  let cursor = 0
  for (let y = 0; y < height; y += 1) {
    const filter = inflated[cursor] ?? 0
    cursor += 1
    const row = Buffer.from(unfilter(filter, inflated.subarray(cursor, cursor + stride), previous, bpp))
    cursor += stride
    previous = row
    for (let x = 0; x < width; x += 1) {
      const target = (y * width + x) * 4
      paintPixel(rgba, target, row, x * bpp, colorType, palette)
    }
  }
  return { width, height, rgba }
}

export function scalePngBytes(bytes: Buffer, maxSide = THUMB_MAX_SIDE): Buffer {
  const decoded = decodePng(bytes)
  const largest = Math.max(decoded.width, decoded.height)
  const scale = largest > maxSide ? maxSide / largest : 1
  const width = Math.max(1, Math.round(decoded.width * scale))
  const height = Math.max(1, Math.round(decoded.height * scale))
  if (width === decoded.width && height === decoded.height) {
    return encodePng(decoded.width, decoded.height, decoded.rgba)
  }
  const rgba = new Uint8Array(width * height * 4)
  for (let y = 0; y < height; y += 1) {
    const sy = Math.min(decoded.height - 1, Math.floor((y * decoded.height) / height))
    for (let x = 0; x < width; x += 1) {
      const sx = Math.min(decoded.width - 1, Math.floor((x * decoded.width) / width))
      const from = (sy * decoded.width + sx) * 4
      const to = (y * width + x) * 4
      rgba[to] = decoded.rgba[from] ?? 0
      rgba[to + 1] = decoded.rgba[from + 1] ?? 0
      rgba[to + 2] = decoded.rgba[from + 2] ?? 0
      rgba[to + 3] = decoded.rgba[from + 3] ?? 0
    }
  }
  return encodePng(width, height, rgba)
}

export function renderTypographicPng(lines: readonly string[], width = THUMB_MAX_SIDE, height = 640): Buffer {
  const rgba = new Uint8Array(width * height * 4)
  fill(rgba, PAPER)
  for (let x = 0; x < width; x += 1) {
    for (let y = 0; y < 28; y += 1) setPixel(rgba, width, x, y, CLAY)
  }
  const scale = 3
  const lineHeight = 8 * scale
  let row = 48
  for (const line of lines.slice(0, 18)) {
    drawText(rgba, width, height, 24, row, line.slice(0, 42), scale)
    row += lineHeight
    if (row > height - 24) break
  }
  return encodePng(width, height, rgba)
}

function drawText(rgba: Uint8Array, width: number, height: number, x: number, y: number, text: string, scale: number): void {
  let cursor = x
  for (const char of text) {
    const glyph = FONT[char.toUpperCase()] ?? FONT[char] ?? [0x1f, 0x11, 0x11, 0x11, 0x11, 0x11, 0x1f]
    for (let row = 0; row < 7; row += 1) {
      const bits = glyph[row] ?? 0
      for (let col = 0; col < 5; col += 1) {
        if (((bits >> (4 - col)) & 1) === 0) continue
        for (let sy = 0; sy < scale; sy += 1) {
          for (let sx = 0; sx < scale; sx += 1) {
            setPixel(rgba, width, cursor + col * scale + sx, y + row * scale + sy, INK, height)
          }
        }
      }
    }
    cursor += 6 * scale
  }
}

function fill(rgba: Uint8Array, color: readonly number[]): void {
  for (let index = 0; index < rgba.length; index += 4) {
    rgba[index] = color[0] ?? 0
    rgba[index + 1] = color[1] ?? 0
    rgba[index + 2] = color[2] ?? 0
    rgba[index + 3] = color[3] ?? 255
  }
}

function setPixel(
  rgba: Uint8Array,
  width: number,
  x: number,
  y: number,
  color: readonly number[],
  height = Math.floor(rgba.length / (width * 4)),
): void {
  if (x < 0 || y < 0 || x >= width || y >= height) return
  const index = (y * width + x) * 4
  rgba[index] = color[0] ?? 0
  rgba[index + 1] = color[1] ?? 0
  rgba[index + 2] = color[2] ?? 0
  rgba[index + 3] = color[3] ?? 255
}

function chunk(type: string, data: Buffer): Buffer {
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = crc32(body)
  const out = Buffer.alloc(12 + data.length)
  out.writeUInt32BE(data.length, 0)
  body.copy(out, 4)
  out.writeUInt32BE(crc, 8 + data.length)
  return out
}

function crc32(buf: Buffer): number {
  let crc = 0xffffffff
  for (const byte of buf) {
    crc ^= byte
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0)
    }
  }
  return (crc ^ 0xffffffff) >>> 0
}

function isInflateCap(error: unknown): boolean {
  return Boolean(error && typeof error === 'object' && (error as { code?: string }).code === 'ERR_BUFFER_TOO_LARGE')
}

function bytesPerPixel(colorType: number): number {
  if (colorType === 0) return 1
  if (colorType === 2) return 3
  if (colorType === 3) return 1
  if (colorType === 4) return 2
  if (colorType === 6) return 4
  throw new Error('unsupported png color')
}

function unfilter(filter: number, row: Buffer, previous: Buffer, bpp: number): Buffer {
  const out = Buffer.alloc(row.length)
  for (let index = 0; index < row.length; index += 1) {
    const value = row[index] ?? 0
    const left = index >= bpp ? (out[index - bpp] ?? 0) : 0
    const up = previous[index] ?? 0
    const upLeft = index >= bpp ? (previous[index - bpp] ?? 0) : 0
    let next = value
    if (filter === 1) next = value + left
    else if (filter === 2) next = value + up
    else if (filter === 3) next = value + Math.floor((left + up) / 2)
    else if (filter === 4) next = value + paeth(left, up, upLeft)
    else if (filter !== 0) throw new Error('unsupported png filter')
    out[index] = next & 0xff
  }
  return out
}

function paeth(left: number, up: number, upLeft: number): number {
  const estimate = left + up - upLeft
  const dl = Math.abs(estimate - left)
  const du = Math.abs(estimate - up)
  const dul = Math.abs(estimate - upLeft)
  if (dl <= du && dl <= dul) return left
  if (du <= dul) return up
  return upLeft
}

function paintPixel(rgba: Uint8Array, target: number, row: Buffer, source: number, colorType: number, palette: Buffer): void {
  if (colorType === 6) {
    rgba[target] = row[source] ?? 0
    rgba[target + 1] = row[source + 1] ?? 0
    rgba[target + 2] = row[source + 2] ?? 0
    rgba[target + 3] = row[source + 3] ?? 255
    return
  }
  if (colorType === 2) {
    rgba[target] = row[source] ?? 0
    rgba[target + 1] = row[source + 1] ?? 0
    rgba[target + 2] = row[source + 2] ?? 0
    rgba[target + 3] = 255
    return
  }
  if (colorType === 0) {
    const gray = row[source] ?? 0
    rgba[target] = gray
    rgba[target + 1] = gray
    rgba[target + 2] = gray
    rgba[target + 3] = 255
    return
  }
  if (colorType === 4) {
    const gray = row[source] ?? 0
    rgba[target] = gray
    rgba[target + 1] = gray
    rgba[target + 2] = gray
    rgba[target + 3] = row[source + 1] ?? 255
    return
  }
  const index = (row[source] ?? 0) * 3
  rgba[target] = palette[index] ?? 0
  rgba[target + 1] = palette[index + 1] ?? 0
  rgba[target + 2] = palette[index + 2] ?? 0
  rgba[target + 3] = 255
}
