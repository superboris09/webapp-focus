import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { deflateSync } from 'node:zlib'
import { describe, it } from 'node:test'

import { IMAGE_TOO_LARGE, ImageLimitError, MAX_IMAGE_BYTES, imageIsAllowed } from './image-limits.js'
import { decodePng, encodePng } from './png.js'

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

describe('image decode caps', () => {
  it('rejects a png whose header claims a huge bitmap before inflating it', () => {
    const bomb = pngWithHeader(100_000, 100_000)
    const before = process.memoryUsage().heapUsed
    assert.throws(() => decodePng(bomb), (error: unknown) => {
      assert.ok(error instanceof ImageLimitError)
      assert.equal(error.message, IMAGE_TOO_LARGE)
      return true
    })
    const grew = process.memoryUsage().heapUsed - before
    assert.ok(grew < 8 * 1024 * 1024)
    assert.equal(imageIsAllowed('png', bomb, bomb.length), false)
  })

  it('rejects a decompression bomb whose header is small', () => {
    const inflated = Buffer.alloc(80_000, 7)
    const bomb = pngWithHeader(1, 1, deflateSync(inflated))
    assert.throws(() => decodePng(bomb), ImageLimitError)
  })

  it('still decodes a small png', () => {
    const rgba = new Uint8Array(2 * 2 * 4)
    rgba[0] = 9
    const decoded = decodePng(encodePng(2, 2, rgba))
    assert.equal(decoded.width, 2)
    assert.equal(decoded.height, 2)
    assert.equal(decoded.rgba[0], 9)
  })

  it('rejects an oversize file and a jpeg or webp whose pixels do not fit', () => {
    const wide = jpegWithSize(20_000, 10)
    assert.equal(imageIsAllowed('jpeg', wide, wide.length), false)
    const photo = jpegWithSize(4000, 3000)
    assert.equal(imageIsAllowed('jpeg', photo, photo.length), true)
    const webp = webpVp8x(100_000, 100_000)
    assert.equal(imageIsAllowed('webp', webp, webp.length), false)
    const lossy = fixture('lossy-640x480.webp')
    assert.equal(imageIsAllowed('webp', lossy, lossy.length), true)
    const wideLossy = fixture('lossy-12000x100.webp')
    assert.equal(imageIsAllowed('webp', wideLossy, wideLossy.length), false)
    const lossless = fixture('lossless-32x16.webp')
    assert.equal(imageIsAllowed('webp', lossless, lossless.length), true)
    const gif = Buffer.alloc(10)
    gif.write('GIF89a')
    gif.writeUInt16LE(32, 6)
    gif.writeUInt16LE(32, 8)
    assert.equal(imageIsAllowed('gif', gif, gif.length), true)
    assert.equal(imageIsAllowed('png', encodePng(2, 2, new Uint8Array(16)), MAX_IMAGE_BYTES + 1), false)
    assert.equal(imageIsAllowed('svg', Buffer.from('<svg></svg>'), 20), true)
  })
})

function pngWithHeader(width: number, height: number, idat = deflateSync(Buffer.from([0, 0, 0, 0, 0]))): Buffer {
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8
  ihdr[9] = 6
  return Buffer.concat([SIGNATURE, chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))])
}

function chunk(type: string, data: Buffer): Buffer {
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const out = Buffer.alloc(12 + data.length)
  out.writeUInt32BE(data.length, 0)
  body.copy(out, 4)
  out.writeUInt32BE(crc32(body), 8 + data.length)
  return out
}

function crc32(buf: Buffer): number {
  let crc = 0xffffffff
  for (const byte of buf) {
    crc ^= byte
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0)
  }
  return (crc ^ 0xffffffff) >>> 0
}

function jpegWithSize(width: number, height: number): Buffer {
  const sof = Buffer.alloc(19)
  sof[0] = 0xff
  sof[1] = 0xd8
  sof[2] = 0xff
  sof[3] = 0xc0
  sof.writeUInt16BE(11, 4)
  sof[6] = 8
  sof.writeUInt16BE(height, 7)
  sof.writeUInt16BE(width, 9)
  sof[11] = 1
  sof[12] = 1
  sof[13] = 0x11
  sof[15] = 0xff
  sof[16] = 0xd9
  return sof
}

function fixture(name: string): Buffer {
  return readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'fixtures', name))
}

function webpVp8x(width: number, height: number): Buffer {
  const bytes = Buffer.alloc(30)
  bytes.write('RIFF', 0, 'ascii')
  bytes.writeUInt32LE(22, 4)
  bytes.write('WEBP', 8, 'ascii')
  bytes.write('VP8X', 12, 'ascii')
  bytes.writeUInt32LE(10, 16)
  bytes[24] = (width - 1) & 0xff
  bytes[25] = ((width - 1) >> 8) & 0xff
  bytes[26] = ((width - 1) >> 16) & 0xff
  bytes[27] = (height - 1) & 0xff
  bytes[28] = ((height - 1) >> 8) & 0xff
  bytes[29] = ((height - 1) >> 16) & 0xff
  return bytes
}
