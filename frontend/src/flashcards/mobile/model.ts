import { t } from '../../i18n/translate'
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
    problems.push(t('flashcards.backup.unknownFormat'))
  }

  if (!isBackupSchemaVersion(backup.version)) {
    problems.push(t('flashcards.backup.unrecognizedVersion'))
  }

  if (!Number.isFinite(Date.parse(backup.exportedAt))) {
    problems.push(t('flashcards.backup.missingExportedAt'))
  }

  const deckIds = new Set<number>()

  for (const deck of backup.decks) {
    if (deckIds.has(deck.id)) {
      problems.push(t('flashcards.backup.duplicateDeck', { id: deck.id }))
    }

    deckIds.add(deck.id)

    if (deck.category !== 'sprache' && deck.category !== 'universitaet') {
      problems.push(t('flashcards.backup.invalidDeckCategory', { id: deck.id }))
    }
  }

  const settingIds = new Set(backup.settings.map((settings) => settings.deckId))

  for (const deck of backup.decks) {
    if (!settingIds.has(deck.id)) {
      problems.push(t('flashcards.backup.missingDeckSettings', { id: deck.id }))
    }
  }

  for (const settings of backup.settings) {
    if (!deckIds.has(settings.deckId)) {
      problems.push(t('flashcards.backup.settingsMissingDeck', { deckId: settings.deckId }))
    }
  }

  const cardIds = new Set<number>()

  for (const card of backup.cards) {
    if (cardIds.has(card.id)) {
      problems.push(t('flashcards.backup.duplicateCard', { id: card.id }))
    }

    cardIds.add(card.id)

    if (!deckIds.has(card.deckId)) {
      problems.push(t('flashcards.backup.cardNoDeck', { id: card.id }))
    }
  }

  const sessions = backup.studySessions ?? []
  const sessionIds = new Set<number>()
  const sessionById = new Map<number, BackupStudySession>()

  for (const session of sessions) {
    if (sessionIds.has(session.id)) {
      problems.push(t('flashcards.backup.duplicateSession', { id: session.id }))
    }

    sessionIds.add(session.id)
    sessionById.set(session.id, session)

    if (!deckIds.has(session.deckId)) {
      problems.push(t('flashcards.backup.sessionNoDeck', { id: session.id }))
    }

    const seenCards = new Set<number>()

    for (const cardId of session.cardIds) {
      if (seenCards.has(cardId)) {
        problems.push(t('flashcards.backup.sessionDuplicateCard', { id: session.id, cardId }))
      }

      seenCards.add(cardId)
      const card = backup.cards.find((item) => item.id === cardId)

      if (!card) {
        problems.push(t('flashcards.backup.sessionMissingCard', { id: session.id, cardId }))
      } else if (card.deckId !== session.deckId) {
        problems.push(t('flashcards.backup.sessionOtherDeck', { id: session.id }))
      }
    }
  }

  for (const review of backup.reviews) {
    if (!cardIds.has(review.cardId)) {
      problems.push(t('flashcards.backup.reviewMissingCard', { cardId: review.cardId }))
    }

    if (![1, 2, 3, 4].includes(review.rating)) {
      problems.push(t('flashcards.backup.invalidReview', { cardId: review.cardId }))
    }

    if (review.studySessionId !== undefined && review.studySessionId !== null) {
      const session = sessionById.get(review.studySessionId)

      if (!session) {
        problems.push(t('flashcards.backup.reviewMissingSession', { sessionId: review.studySessionId }))
      } else if (!session.cardIds.includes(review.cardId)) {
        problems.push(t('flashcards.backup.reviewMissingInSession', { cardId: review.cardId }))
      }
    }
  }

  for (const session of sessions) {
    for (const cardId of session.cardIds) {
      const rated = backup.reviews.some(
        (review) => review.studySessionId === session.id && review.cardId === cardId
      )

      if (!rated) {
        problems.push(t('flashcards.backup.sessionUnratedCard', { id: session.id, cardId }))
      }
    }
  }

  const scheduled = new Set<number>()

  for (const schedule of backup.schedules) {
    if (scheduled.has(schedule.cardId)) {
      problems.push(t('flashcards.backup.duplicateSchedule', { cardId: schedule.cardId }))
    }

    scheduled.add(schedule.cardId)

    if (!cardIds.has(schedule.cardId)) {
      problems.push(t('flashcards.backup.scheduleMissingCard', { cardId: schedule.cardId }))
    }

    if (![0, 1, 2, 3].includes(schedule.state)) {
      problems.push(t('flashcards.backup.invalidSchedule', { cardId: schedule.cardId }))
    }
  }

  for (const cardId of cardIds) {
    if (!scheduled.has(cardId)) {
      problems.push(t('flashcards.backup.missingFsrs', { cardId }))
    }
  }

  const media = backup.media ?? []
  const cardMedia = backup.cardMedia ?? []
  const mediaById = new Map(media.map((file) => [file.id, file]))

  for (const file of media) {
    const decoded = decodeBase64(file.dataBase64)
    if (!decoded || decoded.length === 0) {
      problems.push(t('flashcards.backup.incompleteImage', { name: file.originalName }))
    }
    if (!file.mimeType.startsWith('image/')) {
      problems.push(t('flashcards.backup.notAnImage', { name: file.originalName }))
    }
  }

  for (const link of cardMedia) {
    if (!cardIds.has(link.cardId) || !mediaById.has(link.mediaId)) {
      problems.push(t('flashcards.backup.imageMissingData'))
    }
    if (link.side !== 'front' && link.side !== 'back') {
      problems.push(t('flashcards.backup.imageNoSide'))
    }
  }

  for (const card of backup.cards) {
    for (const side of ['front', 'back'] as const) {
      const parsed = parseCardHtml(card[side])
      if (!parsed.ok) {
        problems.push(t('flashcards.backup.cardHtml', { id: card.id }))
        continue
      }
      for (const name of parsed.images) {
        const linked = cardMedia.some((link) => {
          const file = mediaById.get(link.mediaId)
          return link.cardId === card.id && link.side === side && file?.originalName === name
        })
        if (!linked) {
          problems.push(t('flashcards.backup.missingImageData', { name, cardId: card.id }))
        }
      }
    }
  }

  return problems.length === 0 ? { ok: true } : { ok: false, problems }
}
