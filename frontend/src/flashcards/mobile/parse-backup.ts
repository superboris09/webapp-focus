import { t } from '../../i18n/translate'
import { formatDateTime } from '../../i18n/format'
import { imageFileKind, storageNameFor } from './images'
import { isSafeImageName } from './html'
import { decodeBase64 } from './base64'
import { BACKUP_FORMAT, isBackupSchemaVersion, validateBackup, type BackupCard, type BackupCardMedia, type BackupDeck, type BackupFile, type BackupMedia, type BackupReview, type BackupSchedule, type BackupSchemaVersion, type BackupStudySession } from './model'
import { MAX_CARD_SIDE_LENGTH } from './settings'
import {
  isExamAttempt,
  isPersonalDifficulty,
  MAX_EXAM_NAME_LENGTH,
  type DeckSettings,
  type ExamAttempt,
  type PersonalDifficulty,
} from './settings'

const MAX_PROBLEMS = 12
const STORED_MEDIA_NAME = /^[a-f0-9]{16}\.(jpg|png|gif|webp)$/
const WEEKDAY = new Set([0, 1, 2, 3, 4, 5, 6])

// Focus adapter: no Expo filesystem, SQLite restore, planning or scheduler imports.
type RestoreMediaFile = { storageName: string; bytes: Uint8Array }
type RestorePreview = {
  exportedAt: string; exportedAtLabel: string; deckCount: number; cardCount: number
  imageCount: number; reviewCount: number; scheduleCount: number
}
const formatBackupTimestamp = (iso: string) => formatDateTime(iso)

export type RestorableBackup = {
  backup: BackupFile
  preview: RestorePreview
  mediaFiles: RestoreMediaFile[]
}

export type BackupInspection =
  | { ok: true; restore: RestorableBackup }
  | { ok: false; problems: string[] }

export function parseBackupDocument(text: string): BackupInspection {
  let value: unknown

  try {
    value = JSON.parse(text)
  } catch {
    return { ok: false, problems: [t('flashcards.backup.invalidJson')] }
  }

  return inspectBackup(value)
}

export function inspectBackup(value: unknown): BackupInspection {
  const problems: string[] = []
  const root = asRecord(value)

  if (!root) {
    return { ok: false, problems: [t('flashcards.backup.unknownFormat')] }
  }

  if (root.format !== BACKUP_FORMAT) {
    return { ok: false, problems: [t('flashcards.backup.unknownFormat')] }
  }

  if (!isBackupSchemaVersion(root.version)) {
    return { ok: false, problems: [t('flashcards.backup.unsupportedVersion')] }
  }

  const version = root.version

  if (typeof root.exportedAt !== 'string' || !Number.isFinite(Date.parse(root.exportedAt))) {
    pushProblem(problems, t('flashcards.backup.missingExportedAt'))
  }

  const decks = readDecks(root.decks, problems)
  const cards = readCards(root.cards, version, problems)
  const reviews = readReviews(root.reviews, version, problems)
  const schedules = readSchedules(root.schedules, problems)
  const settings = readSettings(root.settings, problems)
  const mediaResult = readMedia(root, version, problems)
  const cardMedia = readCardMedia(version >= 2 ? root.cardMedia : (root.cardMedia ?? []), problems)
  const studySessions = readStudySessions(root, version, problems)

  if (problems.length > 0 || !decks || !cards || !reviews || !schedules || !settings || !mediaResult || !cardMedia || !studySessions) {
    return { ok: false, problems: problems.length > 0 ? problems : [t('flashcards.backup.incomplete')] }
  }

  const exportedAt = root.exportedAt as string
  const backup: BackupFile = {
    format: BACKUP_FORMAT,
    version,
    exportedAt,
    decks: [...decks].sort((left, right) => left.id - right.id),
    settings: [...settings].sort((left, right) => left.deckId - right.deckId),
    cards: [...cards].sort((left, right) => left.id - right.id),
    reviews: [...reviews].sort((left, right) => left.id - right.id),
    schedules: [...schedules].sort((left, right) => left.cardId - right.cardId),
    studySessions: [...studySessions].sort((left, right) => left.id - right.id),
    media: [...mediaResult.media].sort((left, right) => left.id - right.id),
    cardMedia: [...cardMedia].sort((left, right) => left.cardId - right.cardId || left.mediaId - right.mediaId || left.side.localeCompare(right.side)),
  }

  const validation = validateBackup(backup)
  if (!validation.ok) {
    return { ok: false, problems: validation.problems.slice(0, MAX_PROBLEMS) }
  }

  return {
    ok: true,
    restore: {
      backup,
      mediaFiles: mediaResult.files,
      preview: {
        exportedAt,
        exportedAtLabel: formatBackupTimestamp(exportedAt),
        deckCount: backup.decks.length,
        cardCount: backup.cards.length,
        imageCount: backup.media?.length ?? 0,
        reviewCount: backup.reviews.length,
        scheduleCount: backup.schedules.length,
      },
    },
  }
}

function readDecks(value: unknown, problems: string[]): BackupDeck[] | null {
  if (!Array.isArray(value)) {
    pushProblem(problems, t('flashcards.backup.missingDecks'))
    return null
  }

  const decks: BackupDeck[] = []
  const seen = new Set<number>()

  for (const entry of value) {
    const row = asRecord(entry)
    const id = row ? asInteger(row.id) : null
    if (!row || id === null || id < 1) {
      pushProblem(problems, t('flashcards.backup.incompleteDeck'))
      continue
    }

    if (seen.has(id)) {
      pushProblem(problems, t('flashcards.backup.duplicateDeck', { id }))
    }
    seen.add(id)

    if (typeof row.name !== 'string' || row.name.trim().length === 0 || row.name.length > 500) {
      pushProblem(problems, t('flashcards.backup.invalidDeckName', { id }))
    }

    if (row.category !== 'sprache' && row.category !== 'universitaet') {
      pushProblem(problems, t('flashcards.backup.invalidDeckCategory', { id }))
    }

    const createdAt = asInteger(row.createdAt)
    if (createdAt === null || createdAt < 0) {
      pushProblem(problems, t('flashcards.backup.invalidDeckDate', { id }))
    }

    if (typeof row.name === 'string' && (row.category === 'sprache' || row.category === 'universitaet') && createdAt !== null && createdAt >= 0) {
      decks.push({ id, name: row.name, category: row.category, createdAt })
    }
  }

  return decks
}

function readCards(value: unknown, version: BackupSchemaVersion, problems: string[]): BackupCard[] | null {
  if (!Array.isArray(value)) {
    pushProblem(problems, t('flashcards.backup.missingCards'))
    return null
  }

  const cards: BackupCard[] = []
  const seen = new Set<number>()

  for (const entry of value) {
    const row = asRecord(entry)
    const id = row ? asInteger(row.id) : null
    const deckId = row ? asInteger(row.deckId) : null
    if (!row || id === null || id < 1 || deckId === null || deckId < 1) {
      pushProblem(problems, t('flashcards.backup.incompleteCard'))
      continue
    }

    if (seen.has(id)) {
      pushProblem(problems, t('flashcards.backup.duplicateCard', { id }))
    }
    seen.add(id)

    if (typeof row.front !== 'string' || typeof row.back !== 'string' || row.front.length > MAX_CARD_SIDE_LENGTH || row.back.length > MAX_CARD_SIDE_LENGTH) {
      pushProblem(problems, t('flashcards.backup.invalidCardText', { id }))
      continue
    }

    if (version >= 2 && !('topic' in row)) {
      pushProblem(problems, t('flashcards.backup.missingTopic', { id }))
      continue
    }

    const topic = row.topic ?? null
    if (topic !== null && (typeof topic !== 'string' || topic.length > 2000)) {
      pushProblem(problems, t('flashcards.backup.invalidTopic', { id }))
      continue
    }

    const createdAt = asInteger(row.createdAt)
    if (createdAt === null || createdAt < 0) {
      pushProblem(problems, t('flashcards.backup.invalidCardDate', { id }))
      continue
    }

    cards.push({ id, deckId, front: row.front, back: row.back, createdAt, topic })
  }

  return cards
}

function readReviews(value: unknown, version: BackupSchemaVersion, problems: string[]): BackupReview[] | null {
  if (!Array.isArray(value)) {
    pushProblem(problems, t('flashcards.backup.missingReviews'))
    return null
  }

  const reviews: BackupReview[] = []
  const seen = new Set<number>()

  for (const entry of value) {
    const row = asRecord(entry)
    const id = row ? asInteger(row.id) : null
    const cardId = row ? asInteger(row.cardId) : null
    const rating = row ? asInteger(row.rating) : null
    const reviewedAt = row ? asInteger(row.reviewedAt) : null

    if (!row || id === null || id < 1 || cardId === null || cardId < 1 || rating === null || reviewedAt === null) {
      pushProblem(problems, t('flashcards.backup.incompleteReview'))
      continue
    }

    if (seen.has(id)) {
      pushProblem(problems, t('flashcards.backup.duplicateReview', { id }))
    }
    seen.add(id)

    if (![1, 2, 3, 4].includes(rating)) {
      pushProblem(problems, t('flashcards.backup.invalidReview', { cardId }))
      continue
    }

    let studySessionId: number | null = null

    if (version >= 3) {
      if (!('studySessionId' in row)) {
        pushProblem(problems, t('flashcards.backup.missingSessionLink', { id }))
        continue
      }

      const parsedSession = asNullableInteger(row.studySessionId)

      if (parsedSession === undefined || (parsedSession !== null && parsedSession < 1)) {
        pushProblem(problems, t('flashcards.backup.invalidReviewSession', { id }))
        continue
      }

      studySessionId = parsedSession
    }

    reviews.push({ id, cardId, rating, reviewedAt, studySessionId })
  }

  return reviews
}

function readSchedules(value: unknown, problems: string[]): BackupSchedule[] | null {
  if (!Array.isArray(value)) {
    pushProblem(problems, t('flashcards.backup.missingSchedules'))
    return null
  }

  const schedules: BackupSchedule[] = []
  const seen = new Set<number>()

  for (const entry of value) {
    const row = asRecord(entry)
    const cardId = row ? asInteger(row.cardId) : null
    if (!row || cardId === null || cardId < 1) {
      pushProblem(problems, t('flashcards.backup.incompleteSchedule'))
      continue
    }

    if (seen.has(cardId)) {
      pushProblem(problems, t('flashcards.backup.duplicateSchedule', { cardId }))
    }
    seen.add(cardId)

    const dueAt = asInteger(row.dueAt)
    const stability = asNonNegative(row.stability)
    const difficulty = asNonNegative(row.difficulty)
    const elapsedDays = asNonNegative(row.elapsedDays)
    const scheduledDays = asNonNegative(row.scheduledDays)
    const learningSteps = asInteger(row.learningSteps)
    const reps = asInteger(row.reps)
    const lapses = asInteger(row.lapses)
    const state = asInteger(row.state)
    const lastReviewAt = asNullableInteger(row.lastReviewAt)
    const introducedAt = asNullableInteger(row.introducedAt)
    const followUpPending = readFollowUpPending(row.followUpPending, cardId, problems)

    if (
      dueAt === null ||
      stability === null ||
      difficulty === null ||
      elapsedDays === null ||
      scheduledDays === null ||
      learningSteps === null ||
      learningSteps < 0 ||
      reps === null ||
      reps < 0 ||
      lapses === null ||
      lapses < 0 ||
      state === null ||
      ![0, 1, 2, 3].includes(state) ||
      lastReviewAt === undefined ||
      introducedAt === undefined ||
      followUpPending === undefined
    ) {
      pushProblem(problems, t('flashcards.backup.invalidSchedule', { cardId }))
      continue
    }

    schedules.push({
      cardId,
      dueAt,
      stability,
      difficulty,
      elapsedDays,
      scheduledDays,
      learningSteps,
      reps,
      lapses,
      state,
      lastReviewAt,
      introducedAt,
      followUpPending,
    })
  }

  return schedules
}

function readSettings(value: unknown, problems: string[]): DeckSettings[] | null {
  if (!Array.isArray(value)) {
    pushProblem(problems, t('flashcards.backup.missingSettings'))
    return null
  }

  const settings: DeckSettings[] = []
  const seen = new Set<number>()

  for (const entry of value) {
    const row = asRecord(entry)
    const deckId = row ? asInteger(row.deckId) : null
    if (!row || deckId === null || deckId < 1) {
      pushProblem(problems, t('flashcards.backup.incompleteSettings'))
      continue
    }

    if (seen.has(deckId)) {
      pushProblem(problems, t('flashcards.backup.duplicateSettings', { deckId }))
    }
    seen.add(deckId)

    const parsed = readDeckSettings(row, deckId, problems)
    if (parsed) {
      settings.push(parsed)
    }
  }

  return settings
}

function readDeckSettings(row: Record<string, unknown>, deckId: number, problems: string[]): DeckSettings | null {
  const newCardsPerDay = asInteger(row.newCardsPerDay)
  const extraNewToday = asInteger(row.extraNewToday)
  const extraDayStart = asNullableInteger(row.extraDayStart)
  const examAt = asNullableInteger(row.examAt)
  const introduceBy = asNullableInteger(row.introduceBy)
  const creditPoints = asNullableInteger(row.creditPoints)
  const examAttempt = asNullableInteger(row.examAttempt)
  const minutesPerStudyDay = asNullableInteger(row.minutesPerStudyDay)
  const dailyGoalOverride = asNullableInteger(row.dailyGoalOverride)
  const weekdays = Array.isArray(row.studyWeekdays) ? row.studyWeekdays : null

  if (
    newCardsPerDay === null ||
    newCardsPerDay < 0 ||
    newCardsPerDay > 999 ||
    extraNewToday === null ||
    extraNewToday < 0 ||
    extraNewToday > 999 ||
    extraDayStart === undefined ||
    typeof row.uniEnabled !== 'boolean' ||
    typeof row.examName !== 'string' ||
    row.examName.trim().length > MAX_EXAM_NAME_LENGTH ||
    examAt === undefined ||
    introduceBy === undefined ||
    creditPoints === undefined ||
    (creditPoints !== null && (creditPoints < 2 || creditPoints > 8)) ||
    examAttempt === undefined ||
    (examAttempt !== null && !isExamAttempt(examAttempt)) ||
    (row.personalDifficulty !== null && !isPersonalDifficulty(String(row.personalDifficulty ?? ''))) ||
    minutesPerStudyDay === undefined ||
    (minutesPerStudyDay !== null && (minutesPerStudyDay < 1 || minutesPerStudyDay > 1440)) ||
    dailyGoalOverride === undefined ||
    (dailyGoalOverride !== null && (dailyGoalOverride < 0 || dailyGoalOverride > 999)) ||
    !weekdays ||
    weekdays.some((day) => !asWeekday(day)) ||
    new Set(weekdays).size !== weekdays.length
  ) {
    pushProblem(problems, t('flashcards.backup.invalidSettings', { deckId }))
    return null
  }

  return {
    deckId,
    newCardsPerDay,
    extraNewToday,
    extraDayStart,
    uniEnabled: row.uniEnabled,
    examName: row.examName.trim(),
    examAt,
    creditPoints,
    examAttempt: examAttempt as ExamAttempt | null,
    personalDifficulty: row.personalDifficulty as PersonalDifficulty | null,
    introduceBy,
    studyWeekdays: weekdays.filter((day): day is number => typeof day === 'number'),
    minutesPerStudyDay,
    dailyGoalOverride,
  }
}

function readStudySessions(
  root: Record<string, unknown>,
  version: BackupSchemaVersion,
  problems: string[]
): BackupStudySession[] | null {
  if (version < 3) {
    return []
  }

  if (!('studySessions' in root) || !Array.isArray(root.studySessions)) {
    pushProblem(problems, t('flashcards.backup.missingSessions'))
    return null
  }

  const sessions: BackupStudySession[] = []
  const seen = new Set<number>()

  for (const entry of root.studySessions) {
    const row = asRecord(entry)
    const id = row ? asInteger(row.id) : null
    const deckId = row ? asInteger(row.deckId) : null
    const startedAt = row ? asInteger(row.startedAt) : null
    const cardIds = row && Array.isArray(row.cardIds) ? row.cardIds : null

    if (!row || id === null || id < 1 || deckId === null || deckId < 1 || startedAt === null || startedAt < 0 || !cardIds) {
      pushProblem(problems, t('flashcards.backup.incompleteSession'))
      continue
    }

    if (seen.has(id)) {
      pushProblem(problems, t('flashcards.backup.duplicateSession', { id }))
    }
    seen.add(id)

    const parsedCards: number[] = []
    let cardsValid = true

    for (const cardId of cardIds) {
      const parsed = asInteger(cardId)

      if (parsed === null || parsed < 1) {
        cardsValid = false
        break
      }

      parsedCards.push(parsed)
    }

    if (!cardsValid) {
      pushProblem(problems, t('flashcards.backup.invalidSessionCard', { id }))
      continue
    }

    sessions.push({ id, deckId, startedAt, cardIds: parsedCards })
  }

  return sessions
}

function readMedia(
  root: Record<string, unknown>,
  version: BackupSchemaVersion,
  problems: string[]
): { media: BackupMedia[]; files: RestoreMediaFile[] } | null {
  if (version >= 2 && !('media' in root)) {
    pushProblem(problems, t('flashcards.backup.missingMedia'))
    return null
  }

  const value = root.media ?? []
  if (!Array.isArray(value)) {
    pushProblem(problems, t('flashcards.backup.missingMedia'))
    return null
  }

  const media: BackupMedia[] = []
  const files: RestoreMediaFile[] = []
  const seenIds = new Set<number>()
  const seenNames = new Set<string>()

  for (const entry of value) {
    const row = asRecord(entry)
    const id = row ? asInteger(row.id) : null
    if (!row || id === null || id < 1 || typeof row.originalName !== 'string' || typeof row.storageName !== 'string' || typeof row.mimeType !== 'string' || typeof row.dataBase64 !== 'string') {
      pushProblem(problems, t('flashcards.backup.incompleteMedia'))
      continue
    }

    if (seenIds.has(id)) {
      pushProblem(problems, t('flashcards.backup.duplicateMedia', { id }))
    }
    seenIds.add(id)

    if (!isSafeImageName(row.originalName)) {
      pushProblem(problems, t('flashcards.backup.invalidImageName', { name: row.originalName }))
    }

    if (!STORED_MEDIA_NAME.test(row.storageName) || seenNames.has(row.storageName)) {
      pushProblem(problems, t('flashcards.backup.invalidStorageName', { name: row.originalName }))
    }
    seenNames.add(row.storageName)

    const decoded = decodeBase64(row.dataBase64)
    const kind = decoded ? imageFileKind(decoded) : null
    if (!decoded || decoded.length === 0 || !kind || kind.mimeType !== row.mimeType || storageNameFor(decoded, kind.extension) !== row.storageName) {
      pushProblem(problems, t('flashcards.backup.incompleteImage', { name: row.originalName }))
      continue
    }

    media.push({
      id,
      storageName: row.storageName,
      originalName: row.originalName,
      mimeType: row.mimeType,
      dataBase64: row.dataBase64,
    })
    files.push({ storageName: row.storageName, bytes: decoded })
  }

  return { media, files }
}

function readCardMedia(value: unknown, problems: string[]): BackupCardMedia[] | null {
  if (!Array.isArray(value)) {
    pushProblem(problems, t('flashcards.backup.missingCardMedia'))
    return null
  }

  const entries = value
  const links: BackupCardMedia[] = []
  const seen = new Set<string>()

  for (const entry of entries) {
    const row = asRecord(entry)
    const cardId = row ? asInteger(row.cardId) : null
    const mediaId = row ? asInteger(row.mediaId) : null
    if (!row || cardId === null || cardId < 1 || mediaId === null || mediaId < 1 || (row.side !== 'front' && row.side !== 'back')) {
      pushProblem(problems, t('flashcards.backup.incompleteCardMedia'))
      continue
    }

    const key = `${cardId}:${row.side}:${mediaId}`
    if (seen.has(key)) {
      pushProblem(problems, t('flashcards.backup.duplicateCardMedia'))
    }
    seen.add(key)
    links.push({ cardId, side: row.side, mediaId })
  }

  return links
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return null
  }

  return value as Record<string, unknown>
}

function asInteger(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) {
    return null
  }

  return value
}

function readFollowUpPending(value: unknown, cardId: number, problems: string[]): boolean | undefined {
  if (value === undefined || value === null) {
    return false
  }

  if (value === true || value === 1) {
    return true
  }

  if (value === false || value === 0) {
    return false
  }

  pushProblem(problems, t('flashcards.backup.invalidFollowUp', { cardId }))
  return undefined
}

function asNullableInteger(value: unknown): number | null | undefined {
  if (value === null) {
    return null
  }

  if (typeof value !== 'number' || !Number.isSafeInteger(value)) {
    return undefined
  }

  return value
}

function asNonNegative(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    return null
  }

  return value
}

function asWeekday(value: unknown): boolean {
  return typeof value === 'number' && Number.isSafeInteger(value) && WEEKDAY.has(value)
}

function pushProblem(problems: string[], problem: string): void {
  if (problems.length < MAX_PROBLEMS && !problems.includes(problem)) {
    problems.push(problem)
  }
}
