import { parseCardHtml } from './html'
import { decodeBase64 } from './base64'
import type { DeckCategory } from './settings'
import type { DeckSettings } from './settings'

export const BACKUP_FORMAT = 'lernkarten-backup'
export const BACKUP_VERSION = 3
export type BackupSchemaVersion = 1 | 2 | 3

export function isBackupSchemaVersion(value: unknown): value is BackupSchemaVersion {
  return value === 1 || value === 2 || value === 3
}

export type BackupDeck = {
  id: number
  name: string
  category: DeckCategory
  createdAt: number
}

export type BackupCard = {
  id: number
  deckId: number
  front: string
  back: string
  createdAt: number
  topic: string | null
}

export type BackupMedia = {
  id: number
  storageName: string
  originalName: string
  mimeType: string
  dataBase64: string
}

export type BackupCardMedia = {
  cardId: number
  side: 'front' | 'back'
  mediaId: number
}

export type BackupReview = {
  id: number
  cardId: number
  rating: number
  reviewedAt: number
  /** Absent in backups written before session history. Null means the review is not part of an exact session. */
  studySessionId?: number | null
}

export type BackupStudySession = {
  id: number
  deckId: number
  startedAt: number
  cardIds: number[]
}

export type BackupSchedule = {
  cardId: number
  dueAt: number
  stability: number
  difficulty: number
  elapsedDays: number
  scheduledDays: number
  learningSteps: number
  reps: number
  lapses: number
  state: number
  lastReviewAt: number | null
  introducedAt: number | null
  /** Absent in backups written before the one-time next-day review. Treated as finished. */
  followUpPending?: boolean
}

export type BackupFile = {
  format: typeof BACKUP_FORMAT
  version: BackupSchemaVersion
  exportedAt: string
  decks: BackupDeck[]
  settings: DeckSettings[]
  cards: BackupCard[]
  reviews: BackupReview[]
  schedules: BackupSchedule[]
  studySessions?: BackupStudySession[]
  media?: BackupMedia[]
  cardMedia?: BackupCardMedia[]
}

export type BackupValidation = { ok: true } | { ok: false; problems: string[] }

export function createBackupFile(input: {
  exportedAt: string
  decks: BackupDeck[]
  settings: DeckSettings[]
  cards: BackupCard[]
  reviews: BackupReview[]
  schedules: BackupSchedule[]
  studySessions?: BackupStudySession[]
  media?: BackupMedia[]
  cardMedia?: BackupCardMedia[]
}): BackupFile {
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: input.exportedAt,
    decks: [...input.decks].sort((left, right) => left.id - right.id),
    settings: [...input.settings].sort((left, right) => left.deckId - right.deckId),
    cards: [...input.cards].sort((left, right) => left.id - right.id),
    reviews: [...input.reviews]
      .map((review) => ({ ...review, studySessionId: review.studySessionId ?? null }))
      .sort((left, right) => left.id - right.id),
    schedules: [...input.schedules].sort((left, right) => left.cardId - right.cardId),
    studySessions: [...(input.studySessions ?? [])]
      .map((session) => ({ ...session, cardIds: [...session.cardIds] }))
      .sort((left, right) => left.id - right.id),
    media: [...(input.media ?? [])].sort((left, right) => left.id - right.id),
    cardMedia: [...(input.cardMedia ?? [])].sort((left, right) => left.cardId - right.cardId || left.mediaId - right.mediaId),
  }
}

/**
 * Checks that a backup describes a consistent database.
 * Reading and checking a backup does not write to the database.
 */
export function validateBackup(backup: BackupFile): BackupValidation {
  const problems: string[] = []

  if (backup.format !== BACKUP_FORMAT) {
    problems.push('Das Sicherungsformat wird nicht erkannt.')
  }

  if (!isBackupSchemaVersion(backup.version)) {
    problems.push('Die Sicherungsversion wird nicht erkannt.')
  }

  if (!Number.isFinite(Date.parse(backup.exportedAt))) {
    problems.push('Der Exportzeitpunkt fehlt.')
  }

  const deckIds = new Set<number>()

  for (const deck of backup.decks) {
    if (deckIds.has(deck.id)) {
      problems.push(`Der Stapel ${deck.id} kommt doppelt vor.`)
    }

    deckIds.add(deck.id)

    if (deck.category !== 'sprache' && deck.category !== 'universitaet') {
      problems.push(`Der Stapel ${deck.id} hat keine gültige Kategorie.`)
    }
  }

  const settingIds = new Set(backup.settings.map((settings) => settings.deckId))

  for (const deck of backup.decks) {
    if (!settingIds.has(deck.id)) {
      problems.push(`Für den Stapel ${deck.id} fehlen die Einstellungen.`)
    }
  }

  for (const settings of backup.settings) {
    if (!deckIds.has(settings.deckId)) {
      problems.push(`Einstellungen verweisen auf den fehlenden Stapel ${settings.deckId}.`)
    }
  }

  const cardIds = new Set<number>()

  for (const card of backup.cards) {
    if (cardIds.has(card.id)) {
      problems.push(`Die Karte ${card.id} kommt doppelt vor.`)
    }

    cardIds.add(card.id)

    if (!deckIds.has(card.deckId)) {
      problems.push(`Die Karte ${card.id} gehört zu keinem gesicherten Stapel.`)
    }
  }

  const sessions = backup.studySessions ?? []
  const sessionIds = new Set<number>()
  const sessionById = new Map<number, BackupStudySession>()

  for (const session of sessions) {
    if (sessionIds.has(session.id)) {
      problems.push(`Die Lernsession ${session.id} kommt doppelt vor.`)
    }

    sessionIds.add(session.id)
    sessionById.set(session.id, session)

    if (!deckIds.has(session.deckId)) {
      problems.push(`Die Lernsession ${session.id} gehört zu keinem gesicherten Stapel.`)
    }

    const seenCards = new Set<number>()

    for (const cardId of session.cardIds) {
      if (seenCards.has(cardId)) {
        problems.push(`Die Lernsession ${session.id} enthält die Karte ${cardId} doppelt.`)
      }

      seenCards.add(cardId)
      const card = backup.cards.find((item) => item.id === cardId)

      if (!card) {
        problems.push(`Die Lernsession ${session.id} verweist auf die fehlende Karte ${cardId}.`)
      } else if (card.deckId !== session.deckId) {
        problems.push(`Die Lernsession ${session.id} enthält eine Karte aus einem anderen Stapel.`)
      }
    }
  }

  for (const review of backup.reviews) {
    if (!cardIds.has(review.cardId)) {
      problems.push(`Eine Bewertung verweist auf die fehlende Karte ${review.cardId}.`)
    }

    if (![1, 2, 3, 4].includes(review.rating)) {
      problems.push(`Eine Bewertung der Karte ${review.cardId} ist ungültig.`)
    }

    if (review.studySessionId !== undefined && review.studySessionId !== null) {
      const session = sessionById.get(review.studySessionId)

      if (!session) {
        problems.push(`Eine Bewertung verweist auf die fehlende Lernsession ${review.studySessionId}.`)
      } else if (!session.cardIds.includes(review.cardId)) {
        problems.push(`Eine Bewertung der Karte ${review.cardId} fehlt in ihrer Lernsession.`)
      }
    }
  }

  for (const session of sessions) {
    for (const cardId of session.cardIds) {
      const rated = backup.reviews.some(
        (review) => review.studySessionId === session.id && review.cardId === cardId
      )

      if (!rated) {
        problems.push(`Die Lernsession ${session.id} enthält die Karte ${cardId} ohne Bewertung.`)
      }
    }
  }

  const scheduled = new Set<number>()

  for (const schedule of backup.schedules) {
    if (scheduled.has(schedule.cardId)) {
      problems.push(`Der Lernzustand der Karte ${schedule.cardId} kommt doppelt vor.`)
    }

    scheduled.add(schedule.cardId)

    if (!cardIds.has(schedule.cardId)) {
      problems.push(`Ein Lernzustand verweist auf die fehlende Karte ${schedule.cardId}.`)
    }

    if (![0, 1, 2, 3].includes(schedule.state)) {
      problems.push(`Der Lernzustand der Karte ${schedule.cardId} ist ungültig.`)
    }
  }

  for (const cardId of cardIds) {
    if (!scheduled.has(cardId)) {
      problems.push(`Für die Karte ${cardId} fehlt der FSRS-Lernzustand.`)
    }
  }

  const media = backup.media ?? []
  const cardMedia = backup.cardMedia ?? []
  const mediaById = new Map(media.map((file) => [file.id, file]))

  for (const file of media) {
    const decoded = decodeBase64(file.dataBase64)
    if (!decoded || decoded.length === 0) {
      problems.push(`Die Bilddatei ${file.originalName} ist in der Sicherung unvollständig.`)
    }
    if (!file.mimeType.startsWith('image/')) {
      problems.push(`Die Datei ${file.originalName} ist kein Bild.`)
    }
  }

  for (const link of cardMedia) {
    if (!cardIds.has(link.cardId) || !mediaById.has(link.mediaId)) {
      problems.push('Ein Bildverweis in der Sicherung zeigt auf fehlende Daten.')
    }
    if (link.side !== 'front' && link.side !== 'back') {
      problems.push('Ein Bild ist keiner Kartenseite zugeordnet.')
    }
  }

  for (const card of backup.cards) {
    for (const side of ['front', 'back'] as const) {
      const parsed = parseCardHtml(card[side])
      if (!parsed.ok) {
        problems.push(`Die Karte ${card.id} enthält HTML, das nicht zuverlässig dargestellt werden kann.`)
        continue
      }
      for (const name of parsed.images) {
        const linked = cardMedia.some((link) => {
          const file = mediaById.get(link.mediaId)
          return link.cardId === card.id && link.side === side && file?.originalName === name
        })
        if (!linked) {
          problems.push(`Für das Bild ${name} auf Karte ${card.id} fehlen die Bilddaten.`)
        }
      }
    }
  }

  return problems.length === 0 ? { ok: true } : { ok: false, problems }
}
