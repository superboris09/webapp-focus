import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { resetLanguageForTests } from '../i18n/language'
import { inspectBackup, verifyImages, type MobileBackup } from './preview'
import { backupFixture } from './testFixtures'
import { PreviewContent } from './FlashcardsPage'
import CardContent from './CardContent'
import { storageNameFor } from './mobile/images'
import { encodeBase64 } from './mobile/base64'

const inspect = (backup: unknown) => inspectBackup('backup.json', JSON.stringify(backup))
describe('Mobile v3 backup validation', () => {
  beforeEach(() => { resetLanguageForTests('de') })
  afterEach(() => { resetLanguageForTests('en') })
  it('retains all original values, precision, optional fields, extensions and exact source', async () => {
    const backup = backupFixture()
    delete backup.schedules[0].followUpPending
    Object.assign(backup, { extension: { futureSetting: 'unverändert' } })
    const source = '\uFEFF' + JSON.stringify(backup, null, 2)
    const result = await inspectBackup('backup.json', source)
    expect(result.backup).toEqual(backup)
    expect(result.source).toBe(source)
    expect(result.backup.settings[0].examName).toBe('  Testprüfung  ')
    expect(result.backup.schedules[0]).not.toHaveProperty('followUpPending')
  })
  it('recognizes re-exports, reordered table rows and object keys; preserves session sequence', async () => {
    const a = backupFixture(), b = backupFixture()
    b.exportedAt = '2026-12-11T00:00:00Z'; b.cards.reverse(); b.decks.reverse()
    const reordered = Object.fromEntries(Object.entries(b).reverse())
    expect((await inspect(a)).fingerprint).toBe((await inspect(reordered)).fingerprint)
    b.studySessions[0].cardIds.reverse()
    expect((await inspect(a)).fingerprint).not.toBe((await inspect(b)).fingerprint)
  })
  it.each(['', '{broken', 'null', '[]', '1', '"backup"', '{"x":1,"x":2}', '{"x":9007199254740993}', '{"x":1e999}'])('rejects invalid or ambiguous JSON %s', async source => {
    await expect(inspectBackup('bad.json', source)).rejects.toThrow()
  })
  const cases: [string, (b: MobileBackup) => void][] = [
    ['wrong format', b => { Object.assign(b, { format: 'other' }) }],
    ['unsupported version', b => { Object.assign(b, { version: 99 }) }],
    ['missing table', b => { Reflect.deleteProperty(b, 'studySessions') }],
    ['null media', b => { Object.assign(b, { media: null }) }],
    ['duplicate deck', b => { b.decks.push(b.decks[0]) }],
    ['duplicate card', b => { b.cards.push(b.cards[0]) }],
    ['duplicate review', b => { b.reviews.push(b.reviews[0]) }],
    ['duplicate schedule', b => { b.schedules.push(b.schedules[0]) }],
    ['duplicate settings', b => { b.settings.push(b.settings[0]) }],
    ['duplicate session', b => { b.studySessions.push(b.studySessions[0]) }],
    ['missing settings', b => { b.settings.pop() }],
    ['missing schedule', b => { b.schedules.pop() }],
    ['card deck reference', b => { b.cards[0].deckId = 999 }],
    ['schedule reference', b => { b.schedules[0].cardId = 999 }],
    ['review reference', b => { b.reviews[0].cardId = 999 }],
    ['session reference', b => { b.reviews[0].studySessionId = 999 }],
    ['missing session assignment', b => { delete b.reviews[0].studySessionId }],
    ['unrated session card', b => { b.studySessions[0].cardIds.push(1) }],
    ['cross-deck session card', b => { b.studySessions[0].cardIds.push(4) }],
    ['invalid rating', b => { b.reviews[0].rating = 5 }],
    ['invalid state', b => { b.schedules[0].state = 4 }],
    ['invalid precision', b => { b.cards[0].id = Number.MAX_SAFE_INTEGER + 1 }],
    ['invalid settings', b => { b.settings[0].studyWeekdays = [1, 1] }],
    ['invalid difficulty type', b => { Object.assign(b.settings[0], { personalDifficulty: ['schwer'] }) }],
    ['missing media data', b => { b.media[0].dataBase64 = '' }],
    ['wrong media hash', b => { b.media[0].storageName = '0000000000000000.png' }],
    ['wrong MIME', b => { b.media[0].mimeType = 'image/jpeg' }],
    ['missing inline image', b => { b.cardMedia = [] }],
    ['missing linked image', b => { b.media = [] }],
    ['duplicate image assignment', b => { b.cardMedia.push(b.cardMedia[0]) }],
    ['unsafe image name', b => { b.media[0].originalName = '../image.png' }],
    ['active HTML', b => { b.cards[0].front = '<script>alert(1)</script>' }],
    ['event handler', b => { b.cards[0].front = '<b onclick="alert(1)">A</b>' }],
    ['remote image', b => { b.cards[0].front = '<img src="https://example.com/a.png">' }],
  ]
  it.each(cases)('rejects the entire backup: %s', async (_, mutate) => {
    const backup = backupFixture(); mutate(backup)
    await expect(inspect(backup)).rejects.toThrow()
  })
  it('checks decoding, not just image magic bytes and checksum', async () => {
    const b = backupFixture(), bytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0])
    b.media[0].dataBase64 = encodeBase64(bytes); b.media[0].storageName = storageNameFor(bytes, 'png')
    const preview = await inspect(b)
    vi.stubGlobal('createImageBitmap', vi.fn().mockRejectedValue(new Error('decode failed')))
    try { await expect(verifyImages(preview.backup)).rejects.toThrow('beschädigt') }
    finally { vi.unstubAllGlobals() }
  })
  it('requires canonical base64 padding', async () => {
    const b = backupFixture()
    b.media[0].dataBase64 = b.media[0].dataBase64.slice(0, -1) + '====='
    await expect(inspect(b)).rejects.toThrow()
  })
  it('escapes filenames and card text; renders only allowlisted nodes', async () => {
    const preview = await inspectBackup('<script>file</script>', JSON.stringify(backupFixture()))
    const html = renderToStaticMarkup(createElement(PreviewContent, { preview, check: { kind: 'new', messages: [] } }))
    expect(html).toContain('&lt;script&gt;file&lt;/script&gt;')
    expect(html).toContain('FSRS-Zustände')
    const card = renderToStaticMarkup(createElement(CardContent, { html: '&lt;script&gt;hello&lt;/script&gt;', backup: preview.backup, cardId: 2, side: 'back' }))
    expect(card).not.toContain('<script>')
    expect(card).toContain('&lt;script&gt;')
  })
})
