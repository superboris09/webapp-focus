import { inspectBackup as inspectMobileBackup } from './mobile/parse-backup'
import type { BackupFile, BackupSchedule } from './mobile/model'
import { decodeBase64, encodeBase64 } from './mobile/base64'

export const MAX_BACKUP_BYTES = 120 * 1024 * 1024
export type MobileBackup = Omit<Required<BackupFile>, 'version' | 'schedules'> & {
  version: 3
  schedules: (Omit<BackupSchedule, 'followUpPending'> & { followUpPending?: boolean | 0 | 1 | null })[]
}
export type BackupPreview = {
  filename: string
  source: string
  fingerprint: string
  backup: MobileBackup
  originalVersion?: number
}

/** Fail closed on ambiguous JSON rather than let JSON.parse silently drop keys. */
function assertUnambiguousJson(source: string) {
  const tokens = source.matchAll(/"(?:[^"\\]|\\[\s\S])*"|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?|true|false|null|[{}\[\]:,]/g)
  let token = tokens.next().value?.[0]
  const peek = (): string | undefined => token
  const advance = () => { token = tokens.next().value?.[0] }
  function visit(depth: number) {
    if (depth > 64) throw new Error('Das JSON ist zu tief verschachtelt.')
    if (token === '{') {
      advance()
      const keys = new Set<string>()
      while (peek() !== '}') {
        const key: string = JSON.parse(token!)
        if (keys.has(key)) throw new Error(`Doppelter JSON-Feldname: ${key}`)
        keys.add(key); advance(); advance(); visit(depth + 1)
        if (peek() === ',') advance(); else break
      }
      advance()
    } else if (token === '[') {
      advance()
      while (peek() !== ']') {
        visit(depth + 1)
        if (peek() === ',') advance(); else break
      }
      advance()
    } else {
      if (token && /^-?\d/.test(token)) {
        const number = Number(token)
        if (!Number.isFinite(number) || (Number.isInteger(number) && !Number.isSafeInteger(number))) {
          throw new Error('Eine Zahl kann nicht verlustfrei verarbeitet werden.')
        }
      }
      advance()
    }
  }
  visit(0)
}

/** Object keys and database table order are irrelevant; session card order is not. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`
  if (value !== null && typeof value === 'object') {
    const row = value as Record<string, unknown>
    return `{${Object.keys(row).sort().map(key => `${JSON.stringify(key)}:${canonical(row[key])}`).join(',')}}`
  }
  return JSON.stringify(value)
}

export async function inspectBackup(filename: string, source: string): Promise<BackupPreview> {
  if (new TextEncoder().encode(source).byteLength > MAX_BACKUP_BYTES) throw new Error('Die Datei ist größer als 120 MiB. Es wird nichts übernommen.')
  const text = source.replace(/^\uFEFF/, '')
  let value: unknown
  try { value = JSON.parse(text) } catch { throw new Error('Die Datei enthält kein gültiges JSON.') }
  assertUnambiguousJson(text)
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Das Backup muss ein JSON-Objekt sein.')
  const root = value as Record<string, unknown>
  if (root.format !== 'lernkarten-backup' || ![1, 2, 3].includes(root.version as number)) throw new Error('Unterstützt wird lernkarten-backup Version 1, 2 oder 3.')
  const originalVersion = root.version as number
  for (const key of ['decks', 'settings', 'cards', 'reviews', 'schedules', ...(originalVersion === 3 ? ['studySessions','media','cardMedia'] : [])]) {
    if (!Array.isArray(root[key])) throw new Error(`Die Liste „${key}“ fehlt oder ist ungültig. Es wird nichts übernommen.`)
  }
  const inspection = inspectMobileBackup(value)
  if (!inspection.ok) throw new Error(inspection.problems.join('\n'))
  // Keep the original data, including whitespace in settings, optional fields and extensions.
  const backup = originalVersion === 3 ? value as MobileBackup : {
    ...root, version: 3,
    cards: (root.cards as Record<string, unknown>[]).map(card => ({ ...card, topic: card.topic ?? null })),
    reviews: (root.reviews as Record<string, unknown>[]).map(review => ({ ...review, studySessionId: review.studySessionId ?? null })),
    studySessions: root.studySessions ?? [], media: root.media ?? [], cardMedia: root.cardMedia ?? [],
  } as MobileBackup
  const normalized = inspectMobileBackup(backup)
  if (!normalized.ok) throw new Error(normalized.problems.join('\n'))
  const problems: string[] = []
  for (const settings of backup.settings) {
    if (settings.personalDifficulty !== null && typeof settings.personalDifficulty !== 'string') {
      problems.push(`Die persönliche Schwierigkeit für Stapel ${settings.deckId} hat einen ungültigen Typ.`)
    }
  }
  const mediaById = new Map(backup.media.map(file => [file.id, file]))
  for (const media of backup.media) {
    const bytes = decodeBase64(media.dataBase64)
    if (!bytes || encodeBase64(bytes) !== media.dataBase64) problems.push(`Ungültige Base64-Kodierung: ${media.originalName}`)
  }
  const imageLinks = new Map<string, Map<string, number>>()
  for (const link of backup.cardMedia) {
    const key = `${link.cardId}:${link.side}`
    const names = imageLinks.get(key) ?? new Map<string, number>()
    const name = mediaById.get(link.mediaId)!.originalName
    if (names.has(name) && names.get(name) !== link.mediaId) problems.push(`Mehrdeutiges Bild „${name}“ auf Karte ${link.cardId}.`)
    names.set(name, link.mediaId)
    imageLinks.set(key, names)
  }
  if (problems.length) throw new Error(problems.slice(0, 12).join('\n'))
  // exportedAt is metadata, not content. Re-exporting the same database is a no-op.
  const { exportedAt: _exportedAt, ...content } = backup
  const sorted = Object.fromEntries(Object.entries(content).map(([key, data]) => {
    if (!Array.isArray(data)) return [key, data]
    if (!['decks', 'settings', 'cards', 'reviews', 'schedules', 'studySessions', 'media', 'cardMedia'].includes(key)) return [key, data]
    const rows = data.map(row => ({ row, key: canonical(row) }))
    rows.sort((a, b) => a.key < b.key ? -1 : a.key > b.key ? 1 : 0)
    return [key, rows.map(item => item.row)]
  }))
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonical(sorted)))
  const fingerprint = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('')
  return { filename, source, fingerprint, backup, originalVersion }
}

/** A matching signature alone does not establish that an image is complete. */
export async function verifyImages(backup: Pick<MobileBackup, 'media'>): Promise<void> {
  for (const media of backup.media) {
    const bytes = decodeBase64(media.dataBase64)!
    const blob = new Blob([new Uint8Array(bytes)], { type: media.mimeType })
    try {
      const bitmap = await createImageBitmap(blob)
      if (!bitmap.width || !bitmap.height) { bitmap.close(); throw new Error('Empty image') }
      bitmap.close()
    } catch { throw new Error(`Das Bild „${media.originalName}“ ist beschädigt oder wird von diesem Browser nicht unterstützt. Es wird nichts übernommen.`) }
  }
}
