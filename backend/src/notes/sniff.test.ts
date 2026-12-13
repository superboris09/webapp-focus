import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { allowsZipMagic, EXTENSIONS, serveHeaders, type Extension } from './domain.js'
import { magicMatches } from './sniff.js'

const ZIP = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00])
const OLE = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00])
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10])
const GIF = Buffer.from('GIF89a')
const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBP')])
const PDF = Buffer.from('%PDF-1.7\n')
const SVG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>')
const TEXT = Buffer.from('# Notes\n\nHello.\n')

function avif(): Buffer {
  const bytes = Buffer.alloc(24)
  bytes.writeUInt32BE(24, 0)
  bytes.write('ftyp', 4, 'ascii')
  bytes.write('avif', 8, 'ascii')
  bytes.write('mif1', 16, 'ascii')
  bytes.write('avif', 20, 'ascii')
  return bytes
}

const SAMPLES: Record<Extension, Buffer> = {
  pdf: PDF,
  png: PNG,
  jpg: JPEG,
  jpeg: JPEG,
  gif: GIF,
  webp: WEBP,
  avif: avif(),
  svg: SVG,
  txt: TEXT,
  md: TEXT,
  docx: ZIP,
  xlsx: ZIP,
  pptx: ZIP,
  doc: OLE,
  xls: OLE,
  ppt: OLE,
  odt: ZIP,
  ods: ZIP,
  odp: ZIP,
  pages: ZIP,
  numbers: ZIP,
  key: ZIP,
}

describe('magic bytes', () => {
  it('accepts each allowlisted extension only with its own signature', () => {
    for (const ext of EXTENSIONS) {
      assert.equal(magicMatches(ext, SAMPLES[ext]), true, ext)
    }
  })

  it('accepts zip magic only for Office, OpenDocument, and iWork', () => {
    for (const ext of EXTENSIONS) {
      assert.equal(magicMatches(ext, ZIP), allowsZipMagic(ext), ext)
    }
    assert.equal(magicMatches('doc', ZIP), true)
    assert.equal(magicMatches('docx', OLE), false)
    assert.equal(magicMatches('pdf', ZIP), false)
    assert.equal(magicMatches('png', ZIP), false)
    assert.equal(magicMatches('txt', ZIP), false)
    assert.equal(magicMatches('svg', ZIP), false)
  })

  it('rejects a text or svg upload that is actually a binary', () => {
    assert.equal(magicMatches('txt', Buffer.from('MZ\x90\x00')), false)
    assert.equal(magicMatches('md', PNG), false)
    assert.equal(magicMatches('svg', PNG), false)
    assert.equal(magicMatches('txt', Buffer.alloc(0)), true)
    assert.equal(magicMatches('svg', Buffer.from('<?xml version="1.0"?>\n<svg></svg>')), true)
    assert.equal(magicMatches('avif', Buffer.from('ftypheic')), false)
  })

  it('serves thumbnails as PNG and never serves SVG as a scriptable image', () => {
    assert.deepEqual(serveHeaders('pdf', 'thumb'), { contentType: 'image/png', disposition: 'inline' })
    assert.deepEqual(serveHeaders('svg', 'original'), {
      contentType: 'application/octet-stream',
      disposition: 'attachment',
    })
    assert.equal(serveHeaders('md', 'original').contentType.includes('html'), false)
    assert.equal(serveHeaders('txt', 'original').contentType, 'text/plain; charset=utf-8')
    assert.deepEqual(serveHeaders('docx', 'preview'), { contentType: 'application/pdf', disposition: 'inline' })
    assert.equal(serveHeaders('docx', 'original').disposition, 'attachment')
  })
})
