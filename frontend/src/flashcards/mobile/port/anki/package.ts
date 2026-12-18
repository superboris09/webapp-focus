import { isSafeImageName, parseCardHtml } from '../../html'
import { imageFileKind } from '../../images'
import { isSafeZipName } from './zip'
import { duplicateIdentity, imageFingerprint, lookupKeys, registrationKeys } from '../import/duplicates'

const ANKI21B_MESSAGE =
  'Dieses Anki-Paket verwendet das neuere Format collection.anki21b. Die Sammlung ist mit Zstandard komprimiert, und diese App kann das nicht entpacken. Exportiere den Stapel in Anki als klassisches Paket mit collection.anki2 oder als CSV/TSV.'

export type AnkiQuery = {
  get(sql: string, ...params: (string | number | null)[]): Promise<Record<string, unknown> | null>
  all(sql: string, ...params: (string | number | null)[]): Promise<Record<string, unknown>[]>
}

export type AnkiImageRef = { side: 'front' | 'back'; name: string }

export type AnkiPreparedCard = {
  front: string
  back: string
  topic: string
  images: AnkiImageRef[]
}

export type AnkiMediaFile = { bytes: Uint8Array; mimeType: string }

export type AnkiPackagePreview = {
  suggestedName: string
  topics: { name: string; cards: number }[]
  found: number
  valid: number
  invalid: number
  duplicatesInFile: number
  imageCards: number
  imageFiles: number
  issues: { topic: string; reason: string }[]
  examples: { front: string; back: string; topic: string; hasImage: boolean }[]
  cards: AnkiPreparedCard[]
  media: Map<string, AnkiMediaFile>
}

export function inspectApkg(files: Map<string, Uint8Array>): { collection: Uint8Array; media: Map<string, Uint8Array> } {
  if (files.has('collection.anki21b') && !files.has('collection.anki2')) {
    throw new Error(ANKI21B_MESSAGE)
  }

  if (!files.has('collection.anki2')) {
    if (files.has('collection.anki21')) {
      throw new Error(
        'Dieses Paket enthält collection.anki21, aber nicht das klassische collection.anki2. Exportiere es in Anki erneut als klassisches Paket.'
      )
    }

    throw new Error('Das Paket enthält keine collection.anki2 und kann nicht importiert werden.')
  }

  const collection = files.get('collection.anki2')
  if (!collection || !isSqliteFile(collection)) {
    throw new Error('Die Sammlung collection.anki2 ist beschädigt.')
  }

  return { collection, media: readMediaMap(files) }
}

export async function readAnkiCollection(query: AnkiQuery, mediaBytes: Map<string, Uint8Array>): Promise<AnkiPackagePreview> {
  const column = await query.get('SELECT models, decks FROM col LIMIT 1')
  if (!column || typeof column.models !== 'string' || typeof column.decks !== 'string') {
    throw new Error('Die Anki-Sammlung enthält keine Kartenvorlagen.')
  }

  const models = parseJsonRecord(column.models, 'Die Kartenvorlagen sind beschädigt.')
  const decks = parseJsonRecord(column.decks, 'Die Anki-Stapel sind beschädigt.')
  const notes = await query.all('SELECT id, mid, flds FROM notes')
  const cards = await query.all('SELECT nid, did, ord FROM cards')
  const notesById = new Map<number, { mid: number; fields: string }>()

  for (const note of notes) {
    const id = numberField(note.id)
    const mid = numberField(note.mid)
    if (id === null || mid === null || typeof note.flds !== 'string') {
      throw new Error('Eine Anki-Notiz konnte nicht gelesen werden.')
    }
    notesById.set(id, { mid, fields: note.flds })
  }

  const prepared: AnkiPreparedCard[] = []
  const issues: { topic: string; reason: string }[] = []
  const seen = new Set<string>()
  let duplicatesInFile = 0
  const topicCounts = new Map<string, number>()
  const usedMedia = new Map<string, AnkiMediaFile>()

  for (const card of cards) {
    const noteId = numberField(card.nid)
    const deckId = numberField(card.did)
    const ordinal = numberField(card.ord)
    const note = noteId === null ? undefined : notesById.get(noteId)
    const topic = deckName(decks, deckId)

    if (!note || ordinal === null) {
      issues.push({ topic, reason: 'Die Karte verweist auf eine fehlende Notiz.' })
      continue
    }

    const model = models[String(note.mid)]
    const rendered = renderNote(model, note.fields, ordinal)

    if (!rendered.ok) {
      issues.push({ topic, reason: rendered.reason })
      continue
    }

    const front = checkSide(rendered.front, 'Vorderseite', mediaBytes)
    if (!front.ok) {
      issues.push({ topic, reason: front.reason })
      continue
    }

    const back = checkSide(rendered.back, 'Rückseite', mediaBytes)
    if (!back.ok) {
      issues.push({ topic, reason: back.reason })
      continue
    }

    const images = [
      ...front.images.map((name) => ({ side: 'front' as const, name, fingerprint: imageFingerprint(mediaBytes.get(name)) })),
      ...back.images.map((name) => ({ side: 'back' as const, name, fingerprint: imageFingerprint(mediaBytes.get(name)) })),
    ]
    const candidate: AnkiPreparedCard = {
      front: rendered.front,
      back: rendered.back,
      topic,
      images: images.map(({ side, name }) => ({ side, name })),
    }
    const identity = duplicateIdentity({ front: candidate.front, back: candidate.back, images })

    if (lookupKeys(identity).some((key) => seen.has(key))) {
      duplicatesInFile += 1
      issues.push({ topic, reason: 'Dieselbe Vorder- und Rückseite kommt in der Datei mehrfach vor.' })
      continue
    }

    for (const key of registrationKeys(identity)) {
      seen.add(key)
    }
    for (const image of images) {
      const bytes = mediaBytes.get(image.name)!
      const kind = imageFileKind(bytes)!
      usedMedia.set(image.name, { bytes, mimeType: kind.mimeType })
    }
    topicCounts.set(topic, (topicCounts.get(topic) ?? 0) + 1)
    prepared.push(candidate)
  }

  const topics = [...topicCounts.entries()]
    .map(([name, count]) => ({ name, cards: count }))
    .sort((left, right) => left.name.localeCompare(right.name, 'de'))

  return {
    suggestedName: sharedRoot(topics.map((topic) => topic.name)),
    topics,
    found: cards.length,
    valid: prepared.length,
    invalid: issues.length - duplicatesInFile,
    duplicatesInFile,
    imageCards: prepared.filter((card) => card.images.length > 0).length,
    imageFiles: usedMedia.size,
    issues,
    examples: prepared.slice(0, 3).map((card) => ({
      front: excerpt(card.front),
      back: excerpt(card.back),
      topic: card.topic,
      hasImage: card.images.length > 0,
    })),
    cards: prepared,
    media: usedMedia,
  }
}

export function withoutDeckDuplicates(
  cards: AnkiPreparedCard[],
  existingKeys: Set<string>,
  media: Map<string, { bytes: Uint8Array }> = new Map()
): { cards: AnkiPreparedCard[]; duplicatesInDeck: number } {
  const accepted: AnkiPreparedCard[] = []
  let duplicatesInDeck = 0

  for (const card of cards) {
    const identity = duplicateIdentity({
      front: card.front,
      back: card.back,
      images: card.images.map((image) => ({
        side: image.side,
        name: image.name,
        fingerprint: imageFingerprint(media.get(image.name)?.bytes),
      })),
    })

    if (lookupKeys(identity).some((key) => existingKeys.has(key))) {
      duplicatesInDeck += 1
      continue
    }

    accepted.push(card)
  }

  return { cards: accepted, duplicatesInDeck }
}

function renderNote(
  model: unknown,
  fields: string,
  ordinal: number
): { ok: true; front: string; back: string } | { ok: false; reason: string } {
  if (!model || typeof model !== 'object') {
    return { ok: false, reason: 'Die Kartenvorlage fehlt.' }
  }

  const record = model as { type?: unknown; flds?: unknown; tmpls?: unknown }
  if (record.type !== 0) {
    return { ok: false, reason: 'Lückentext- oder Spezialkarten können nicht zuverlässig dargestellt werden.' }
  }

  const names = fieldNames(record.flds)
  const templates = Array.isArray(record.tmpls) ? record.tmpls : []
  const template = templates[ordinal] as { qfmt?: unknown; afmt?: unknown } | undefined

  if (!names || !template || typeof template.qfmt !== 'string' || typeof template.afmt !== 'string') {
    return { ok: false, reason: 'Die Kartenvorlage kann nicht zuverlässig gelesen werden.' }
  }

  const values = fields.split('\u001f')
  const byName: Record<string, string> = {}
  names.forEach((name, index) => {
    byName[name] = values[index] ?? ''
  })

  const front = applyTemplate(template.qfmt, byName)
  if (!front.ok) {
    return front
  }

  const answer = template.afmt.replaceAll('{{FrontSide}}', '').replace(/<hr\b[^>]*>/gi, '')
  const back = applyTemplate(answer, byName)
  if (!back.ok) {
    return back
  }

  return { ok: true, front: front.html.trim(), back: back.html.trim() }
}

function applyTemplate(template: string, fields: Record<string, string>): { ok: true; html: string } | { ok: false; reason: string } {
  if (/\{\{[#/^]|{{(?:cloze|type|hint):/i.test(template)) {
    return { ok: false, reason: 'Diese Kartenvorlage enthält Bedingungen oder Spezialfelder und wird nicht importiert.' }
  }

  let result = ''
  const pattern = /\{\{([^{}]+)\}\}/g
  let last = 0
  let match: RegExpExecArray | null

  while ((match = pattern.exec(template)) !== null) {
    result += template.slice(last, match.index)
    const name = match[1]!.trim()
    if (name === 'FrontSide') {
      return { ok: false, reason: 'Die Vorderseite kann in dieser Vorlage nicht aufgelöst werden.' }
    }
    if (!Object.prototype.hasOwnProperty.call(fields, name)) {
      return { ok: false, reason: `Das Vorlagenfeld ${name} ist nicht vorhanden.` }
    }
    result += fields[name]
    last = match.index + match[0].length
  }

  return { ok: true, html: result + template.slice(last) }
}

function checkSide(
  html: string,
  label: 'Vorderseite' | 'Rückseite',
  mediaBytes: Map<string, Uint8Array>
): { ok: true; images: string[] } | { ok: false; reason: string } {
  if (html.length > 10000) {
    return { ok: false, reason: `Die ${label} ist länger als 10000 Zeichen.` }
  }

  if (/\[sound:|<script\b|javascript:/i.test(html)) {
    return { ok: false, reason: `Die ${label} enthält Audio oder aktive Inhalte und wird nicht importiert.` }
  }

  const parsed = parseCardHtml(html)
  if (!parsed.ok) {
    return { ok: false, reason: `${label}: ${parsed.reason}` }
  }

  for (const name of parsed.images) {
    if (!isSafeImageName(name)) {
      return { ok: false, reason: `Ein Bild auf der ${label} hat einen unsicheren Dateinamen.` }
    }
    const bytes = mediaBytes.get(name)
    if (!bytes) {
      return { ok: false, reason: `Das Bild ${name} fehlt im Anki-Paket.` }
    }
    if (!imageFileKind(bytes)) {
      return { ok: false, reason: `Das Bild ${name} hat ein Format, das nicht angezeigt werden kann.` }
    }
  }

  return { ok: true, images: parsed.images }
}

function readMediaMap(files: Map<string, Uint8Array>): Map<string, Uint8Array> {
  const media = files.get('media')
  if (!media) {
    return new Map()
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(new TextDecoder().decode(media).replace(/^\uFEFF/, ''))
  } catch {
    throw new Error('Die Medienzuordnung im Anki-Paket ist ungültig.')
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Die Medienzuordnung im Anki-Paket ist ungültig.')
  }

  const result = new Map<string, Uint8Array>()

  for (const [entry, filename] of Object.entries(parsed)) {
    if (!isSafeZipName(entry) || typeof filename !== 'string' || !isSafeZipName(filename)) {
      throw new Error('Die Medienzuordnung enthält einen unsicheren Dateinamen.')
    }
    const bytes = files.get(entry)
    if (!bytes) {
      continue
    }
    result.set(filename, bytes)
  }

  return result
}

function fieldNames(fields: unknown): string[] | null {
  if (!Array.isArray(fields)) {
    return null
  }

  const names: string[] = []
  for (const field of fields) {
    if (!field || typeof field !== 'object' || typeof (field as { name?: unknown }).name !== 'string') {
      return null
    }
    names.push((field as { name: string }).name)
  }

  return names
}

function deckName(decks: Record<string, unknown>, deckId: number | null): string {
  const deck = deckId === null ? undefined : decks[String(deckId)]
  const name = deck && typeof deck === 'object' ? (deck as { name?: unknown }).name : undefined
  return typeof name === 'string' && name.trim().length > 0 ? name.trim() : 'Anki'
}

function sharedRoot(topics: string[]): string {
  if (topics.length === 0) {
    return 'Anki-Import'
  }

  const parts = topics.map((topic) => topic.split('::'))
  const first = parts[0] ?? []
  let depth = 0

  while (depth < first.length && parts.every((part) => part[depth] === first[depth])) {
    depth += 1
  }

  return first.slice(0, Math.max(depth, 1)).join('::') || 'Anki-Import'
}

function excerpt(html: string): string {
  const parsed = parseCardHtml(html)
  const text = parsed.ok ? parsed.text : html
  const single = text.replace(/\s+/g, ' ').trim()
  return single.length > 80 ? `${single.slice(0, 80)}…` : single
}

function parseJsonRecord(value: string, message: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(value) as unknown
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error(message)
    }
    return parsed as Record<string, unknown>
  } catch {
    throw new Error(message)
  }
}

function numberField(value: unknown): number | null {
  if (typeof value === 'bigint') {
    const number = Number(value)
    return Number.isSafeInteger(number) ? number : null
  }

  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function isSqliteFile(bytes: Uint8Array): boolean {
  return new TextDecoder().decode(bytes.subarray(0, 15)) === 'SQLite format 3'
}
