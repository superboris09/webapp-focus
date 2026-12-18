import { createBackupFile } from './mobile/model'
import { decodeBase64 } from './mobile/base64'
import { storageNameFor } from './mobile/images'
import type { MobileBackup } from './preview'

/** Synthetic test data, emitted through the unchanged mobile createBackupFile function. */
export function backupFixture(): MobileBackup {
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
  return createBackupFile({
    exportedAt: '2026-12-10T10:00:00.000Z',
    decks: [{ id: 1, name: 'Mechanik', category: 'universitaet', createdAt: 1700000000000 },
      { id: 2, name: 'Spanisch', category: 'sprache', createdAt: 1700000000001 }],
    settings: [1, 2].map(deckId => ({ deckId, newCardsPerDay: 7, extraNewToday: 2, extraDayStart: 1730000000000,
      uniEnabled: deckId === 1, examName: '  Testprüfung  ', examAt: 1799999999999, creditPoints: 6,
      examAttempt: 2, personalDifficulty: 'schwer', introduceBy: 1799000000000, studyWeekdays: [1, 3, 5],
      minutesPerStudyDay: 35, dailyGoalOverride: 8 })),
    cards: [0, 1, 2, 3].map(state => ({ id: state + 1, deckId: state < 3 ? 1 : 2,
      front: state === 0 ? '<b>Kraft</b><img src="pixel.png">' : `Frage ${state}`,
      back: `Antwort ${state}`, createdAt: 1700000000010 + state, topic: state === 0 ? 'Dynamik' : null })),
    schedules: [0, 1, 2, 3].map(state => ({ cardId: state + 1, dueAt: 1799990000000 + state,
      stability: state === 0 ? 0 : 3.141592653589793, difficulty: state === 0 ? 0 : 6.123456789,
      elapsedDays: 1.25, scheduledDays: 3.5, learningSteps: state === 1 ? 1 : 0,
      reps: state === 0 ? 0 : 2, lapses: state === 3 ? 1 : 0, state,
      lastReviewAt: state === 0 ? null : 1799900000000, introducedAt: state === 0 ? null : 1799800000000,
      followUpPending: state === 1 })),
    reviews: [{ id: 1, cardId: 2, rating: 1, reviewedAt: 1799800000000, studySessionId: 1 },
      { id: 2, cardId: 2, rating: 3, reviewedAt: 1799900000000, studySessionId: 1 },
      { id: 3, cardId: 3, rating: 4, reviewedAt: 1799900000000, studySessionId: 1 },
      { id: 4, cardId: 4, rating: 2, reviewedAt: 1799900000000, studySessionId: 2 },
      { id: 5, cardId: 4, rating: 3, reviewedAt: 1799910000000, studySessionId: null }],
    studySessions: [{ id: 1, deckId: 1, startedAt: 1799800000000, cardIds: [3, 2] },
      { id: 2, deckId: 2, startedAt: 1799900000000, cardIds: [4] }],
    media: [{ id: 1, storageName: storageNameFor(decodeBase64(png)!, 'png'), originalName: 'pixel.png', mimeType: 'image/png', dataBase64: png }],
    cardMedia: [{ cardId: 1, side: 'front', mediaId: 1 }],
  }) as MobileBackup
}
