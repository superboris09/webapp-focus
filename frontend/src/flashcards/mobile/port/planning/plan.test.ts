import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, beforeEach, test } from 'vitest'
import { resetLanguageForTests } from '../../../../i18n/language'

beforeEach(() => { resetLanguageForTests('de') })
afterEach(() => { resetLanguageForTests('en') })
import { State } from 'ts-fsrs'

import {
  DELETE_DECK_SETTINGS_SQL,
  DECK_SETTINGS_MIGRATION_SQL,
  SELECT_DECK_SETTINGS_SQL,
  UPSERT_DECK_SETTINGS_SQL,
} from '../db/deck-settings-sql'
import { mapSettingsRow, settingsToParams, type SettingsRow } from '../db/settings-map'
import { buildStudyQueue } from '../../learning/queue'
import { NEW_CARDS_PER_DAY } from '../../learning/settings'
import { applyRating, createNewSnapshot, currentRetrievability } from '../../learning/scheduler'
import { formatGermanDate, parseGermanDate } from './dates'
import { validateDeckPlanForm, type DeckPlanForm } from './form'
import {
  buildLearningPlan,
  canRankExam,
  defaultDeckSettings,
  effectiveNewCardLimit,
  MASTERY_RETRIEVABILITY,
  PRIORITY_WEIGHTS,
  rankExamPriorities,
  type DeckSettings,
  type PlanCard,
} from './plan'

const V4_SCHEMA = `
CREATE TABLE decks (
  id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
  name TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('sprache', 'universitaet')),
  created_at INTEGER NOT NULL
);
CREATE TABLE cards (
  id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
  deck_id INTEGER NOT NULL,
  front TEXT NOT NULL,
  back TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (deck_id) REFERENCES decks(id) ON DELETE CASCADE
);
CREATE TABLE reviews (
  id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
  card_id INTEGER NOT NULL,
  rating INTEGER NOT NULL CHECK (rating IN (1, 2, 3, 4)),
  reviewed_at INTEGER NOT NULL,
  FOREIGN KEY (card_id) REFERENCES cards(id) ON DELETE CASCADE
);
CREATE TABLE card_schedules (
  card_id INTEGER PRIMARY KEY NOT NULL,
  due_at INTEGER NOT NULL,
  stability REAL NOT NULL,
  difficulty REAL NOT NULL,
  elapsed_days REAL NOT NULL,
  scheduled_days REAL NOT NULL,
  learning_steps INTEGER NOT NULL,
  reps INTEGER NOT NULL,
  lapses INTEGER NOT NULL,
  state INTEGER NOT NULL CHECK (state IN (0, 1, 2, 3)),
  last_review_at INTEGER,
  introduced_at INTEGER,
  follow_up_pending INTEGER NOT NULL DEFAULT 0,
  FOREIGN KEY (card_id) REFERENCES cards(id) ON DELETE CASCADE
);
`

const thursday = new Date(2026, 9, 29, 12, 0, 0)
const friday = new Date(2026, 9, 30, 12, 0, 0)
const introduceBy = new Date(2026, 10, 5).getTime()
const laterExam = new Date(2026, 10, 20).getTime()

test('29 October 2026 is a Thursday in the local calendar', () => {
  assert.equal(thursday.getDay(), 4)
})

test('each deck keeps its own limit and extra cards expire after that day', () => {
  const today = new Date(2026, 9, 29, 8, 0, 0)
  const tomorrow = new Date(2026, 9, 30, 8, 0, 0)
  const first = {
    ...defaultDeckSettings(1),
    newCardsPerDay: 20,
    extraNewToday: 10,
    extraDayStart: todayStart(today),
  }
  const second = { ...defaultDeckSettings(2), newCardsPerDay: 0 }

  assert.equal(defaultDeckSettings(3).newCardsPerDay, NEW_CARDS_PER_DAY)
  assert.equal(effectiveNewCardLimit(first, today), 30)
  assert.equal(effectiveNewCardLimit(first, tomorrow), 20)
  assert.equal(effectiveNewCardLimit(second, today), 0)
})

test('due reviews do not consume the new-card limit', () => {
  const now = thursday.getTime()
  const due = Array.from({ length: 3 }, (_, index) => ({
    id: index + 1,
    createdAt: index,
    state: State.Review,
    dueAt: now - 1000,
    introducedAt: now - 86_400_000,
  }))
  const fresh = Array.from({ length: 20 }, (_, index) => ({
    id: index + 10,
    createdAt: index,
    state: State.New,
    dueAt: now,
    introducedAt: null,
  }))
  const bounds = { start: todayStart(thursday), end: todayStart(new Date(2026, 9, 30)) }
  const limited = buildStudyQueue([...due, ...fresh], now, bounds.start, bounds.end, 5)
  const withExtra = buildStudyQueue([...due, ...fresh], now, bounds.start, bounds.end, 15)
  const paused = buildStudyQueue([...due, ...fresh], now, bounds.start, bounds.end, 0)

  assert.equal(limited.due.length, 3)
  assert.equal(limited.fresh.length, 5)
  assert.equal(withExtra.due.length, 3)
  assert.equal(withExtra.fresh.length, 15)
  assert.equal(paused.due.length, 3)
  assert.equal(paused.fresh.length, 0)
})

test('settings survive in sqlite without touching cards, reviews or FSRS rows', () => {
  const db = new DatabaseSync(':memory:')
  db.exec('PRAGMA foreign_keys = ON')
  db.exec(V4_SCHEMA)
  db.prepare('INSERT INTO decks (name, category, created_at) VALUES (?, ?, ?)').run('Mechanik', 'universitaet', 10)
  db.prepare('INSERT INTO decks (name, category, created_at) VALUES (?, ?, ?)').run('Türkisch', 'sprache', 11)
  db.prepare('INSERT INTO cards (deck_id, front, back, created_at) VALUES (?, ?, ?, ?)').run(
    1,
    "Kraft",
    "O'Brien",
    12
  )
  db.prepare('INSERT INTO reviews (card_id, rating, reviewed_at) VALUES (?, ?, ?)').run(1, 3, 13)
  db.prepare(
    `INSERT INTO card_schedules (
      card_id, due_at, stability, difficulty, elapsed_days, scheduled_days,
      learning_steps, reps, lapses, state, last_review_at, introduced_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(1, 123456789, 4.5, 6.5, 1, 3, 0, 2, 0, State.Review, 13, 13)

  assert.equal(/DROP\s+TABLE/i.test(DECK_SETTINGS_MIGRATION_SQL), false)
  assert.equal(/DELETE\s+FROM/i.test(DECK_SETTINGS_MIGRATION_SQL), false)
  db.exec(DECK_SETTINGS_MIGRATION_SQL)
  db.exec(DECK_SETTINGS_MIGRATION_SQL)

  const first = savedSettings(1, { newCardsPerDay: 20, examName: "O'Brien", uniEnabled: true })
  const second = savedSettings(2, { newCardsPerDay: 50 })
  db.prepare(UPSERT_DECK_SETTINGS_SQL).run(...settingsToParams(first))
  db.prepare(UPSERT_DECK_SETTINGS_SQL).run(...settingsToParams({ ...first, newCardsPerDay: 12 }))
  db.prepare(UPSERT_DECK_SETTINGS_SQL).run(...settingsToParams(second))

  const rows = db.prepare(`${SELECT_DECK_SETTINGS_SQL} ORDER BY deck_id`).all()
  assert.equal(rows.length, 2)
  const mapped = rows.map((row) => mapSettingsRow(row as SettingsRow))
  assert.equal(mapped[0]?.newCardsPerDay, 12)
  assert.equal(mapped[0]?.examName, "O'Brien")
  assert.equal(mapped[0]?.uniEnabled, true)
  assert.equal(mapped[1]?.newCardsPerDay, 50)
  assert.equal(mapped[1]?.uniEnabled, false)

  const today = new Date()
  const withExtra = mapSettingsRow({
    ...(rows[0] as SettingsRow),
    extra_new_today: 7,
    extra_day_start: todayStart(today),
  })
  assert.equal(effectiveNewCardLimit(withExtra, today), 19)
  assert.equal(effectiveNewCardLimit(withExtra, new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1)), 12)

  const card = db.prepare('SELECT front, back FROM cards WHERE id = 1').get()
  const review = db.prepare('SELECT rating, reviewed_at FROM reviews WHERE card_id = 1').get()
  const schedule = db.prepare('SELECT due_at, stability, state FROM card_schedules WHERE card_id = 1').get()
  assert.equal(card?.front, 'Kraft')
  assert.equal(card?.back, "O'Brien")
  assert.equal(review?.rating, 3)
  assert.equal(review?.reviewed_at, 13)
  assert.equal(schedule?.due_at, 123456789)
  assert.equal(schedule?.stability, 4.5)
  assert.equal(schedule?.state, State.Review)

  db.prepare(DELETE_DECK_SETTINGS_SQL).run(1)
  assert.equal(Number(db.prepare('SELECT COUNT(*) AS count FROM cards').get()?.count), 1)
  assert.equal(Number(db.prepare('SELECT COUNT(*) AS count FROM reviews').get()?.count), 1)
  assert.equal(Number(db.prepare('SELECT COUNT(*) AS count FROM card_schedules').get()?.count), 1)
  assert.equal(Number(db.prepare('SELECT COUNT(*) AS count FROM deck_settings WHERE deck_id = 1').get()?.count), 0)
  db.close()
})

test('the daily goal follows new cards, the deadline and missed study days', () => {
  const base = uniSettings({ newCardsPerDay: 5, introduceBy, examAt: laterExam })
  const thirty = buildLearningPlan({ now: thursday, settings: base, cards: newCards(30) })
  const forty = buildLearningPlan({ now: thursday, settings: base, cards: newCards(40) })
  const afterMissedDay = buildLearningPlan({ now: friday, settings: base, cards: newCards(30) })
  const earlierExam = buildLearningPlan({
    now: thursday,
    settings: uniSettings({ newCardsPerDay: 5, introduceBy, examAt: new Date(2026, 10, 2).getTime() }),
    cards: newCards(30),
  })

  assert.equal(thirty.studyDaysRemaining, 6)
  assert.equal(thirty.recommendedNewPerDay, 5)
  assert.equal(thirty.newCount, 30)
  assert.equal(forty.recommendedNewPerDay, 7)
  assert.equal(afterMissedDay.studyDaysRemaining, 5)
  assert.equal(afterMissedDay.recommendedNewPerDay, 6)
  assert.equal(earlierExam.studyDaysRemaining, 3)
  assert.equal(earlierExam.recommendedNewPerDay, 10)
  assert.equal(earlierExam.notices.some((notice) => notice.code === 'wish_after_exam'), true)
})

test('a manual goal stays separate from the recommendation and the stored limit', () => {
  const settings = uniSettings({
    newCardsPerDay: 5,
    introduceBy,
    examAt: laterExam,
    dailyGoalOverride: 8,
  })
  const dueAt = thursday.getTime() - 1000
  const cards = [...newCards(30), reviewCard(0.4, dueAt)]
  const plan = buildLearningPlan({ now: thursday, settings, cards })

  assert.equal(plan.recommendedNewPerDay, 5)
  assert.equal(plan.activeDailyGoal, 8)
  assert.equal(plan.goalOverridden, true)
  assert.equal(plan.effectiveNewLimit, 5)
  assert.equal(plan.limitCoversGoal, false)
  assert.equal(plan.dueCount, 1)
  assert.equal(cards[30]?.dueAt, dueAt)
})

test('progress covers an empty deck, partial reviews and a fully introduced deck', () => {
  const settings = defaultDeckSettings(1)
  const empty = buildLearningPlan({ now: thursday, settings, cards: [] })
  const partial = buildLearningPlan({
    now: thursday,
    settings,
    cards: [
      { state: State.New, dueAt: thursday.getTime() - 1000, introducedAt: null, reviewCount: 0, retrievability: 0.99 },
      reviewCard(0.8, thursday.getTime() + 86_400_000),
    ],
  })
  const complete = buildLearningPlan({
    now: thursday,
    settings,
    cards: [reviewCard(0.95, thursday.getTime() + 1000), reviewCard(0.5, thursday.getTime() + 2000)],
  })

  assert.equal(empty.total, 0)
  assert.equal(empty.introductionRatio, null)
  assert.equal(empty.knowledgeRatio, null)
  assert.equal(empty.masteredCount, 0)
  assert.equal(empty.recommendedNewPerDay, null)
  assert.equal(partial.newCount, 1)
  assert.equal(partial.dueCount, 0)
  assert.equal(partial.introduced, 1)
  assert.equal(partial.introductionRatio, 0.5)
  assert.equal(partial.knowledgeRatio, 0.4)
  assert.equal(partial.masteredCount, 0)
  assert.equal(complete.introductionRatio, 1)
  assert.equal(complete.newCount, 0)
  assert.equal(complete.knowledgeRatio, 0.725)
  assert.equal(complete.masteredCount, 1)
  assert.equal(complete.masteryThreshold, MASTERY_RETRIEVABILITY)
})

test('retrievability comes from the stored FSRS state and does not move the due date', () => {
  const reviewedAt = new Date(2026, 9, 28, 12, 0, 0)
  const snapshot = applyRating(createNewSnapshot(reviewedAt), 3, reviewedAt)
  const dueAt = snapshot.dueAt
  const retrievability = currentRetrievability(snapshot, thursday)
  const plan = buildLearningPlan({
    now: thursday,
    settings: defaultDeckSettings(4),
    cards: [
      {
        state: snapshot.state,
        dueAt: snapshot.dueAt,
        introducedAt: reviewedAt.getTime(),
        reviewCount: 1,
        retrievability,
      },
    ],
  })

  assert.equal(snapshot.dueAt, dueAt)
  assert.equal(currentRetrievability(createNewSnapshot(thursday), thursday), 0)
  assert.ok(retrievability > 0 && retrievability <= 1)
  assert.equal(plan.knowledgeRatio, retrievability)
  assert.equal(plan.introductionRatio, 1)
})

test('an overdue deadline and a short time budget stay visible', () => {
  const overdue = buildLearningPlan({
    now: thursday,
    settings: uniSettings({
      newCardsPerDay: 5,
      introduceBy: new Date(2026, 9, 28).getTime(),
      examAt: new Date(2026, 9, 28).getTime(),
      minutesPerStudyDay: 5,
    }),
    cards: newCards(4),
  })
  const impossible = buildLearningPlan({
    now: thursday,
    settings: uniSettings({
      newCardsPerDay: 2,
      introduceBy,
      examAt: laterExam,
      minutesPerStudyDay: 10,
    }),
    cards: [...newCards(31), reviewCard(0.2, thursday.getTime() - 1000), reviewCard(0.2, thursday.getTime() - 1000)],
  })

  assert.equal(overdue.deadlineStatus, 'overdue')
  assert.equal(overdue.studyDaysRemaining, 0)
  assert.equal(overdue.recommendedNewPerDay, 4)
  assert.equal(overdue.budgetRealistic, false)
  assert.equal(overdue.notices.some((notice) => notice.code === 'overdue'), true)
  assert.equal(overdue.notices.some((notice) => notice.code === 'budget_short'), true)
  assert.equal(impossible.recommendedNewPerDay, 6)
  assert.equal(impossible.limitCoversGoal, false)
  assert.equal(impossible.budgetRealistic, false)
  assert.ok((impossible.requiredMinutes ?? 0) > 10)
})

test('priority raises a third attempt without replacing a more urgent exam', () => {
  const weightSum = Object.values(PRIORITY_WEIGHTS).reduce((sum, weight) => sum + weight, 0)
  assert.ok(Math.abs(weightSum - 1) < 1e-10)

  const urgent = rankedDeck(1, 'Früh', {
    attempt: 1,
    credits: 8,
    difficulty: 'schwer',
    examAt: new Date(2026, 9, 31).getTime(),
    newCount: 80,
  })
  const distant = rankedDeck(2, 'Spät', {
    attempt: 3,
    credits: 2,
    difficulty: 'leicht',
    examAt: new Date(2027, 1, 26).getTime(),
    newCount: 5,
    introduced: 45,
  })
  const order = rankExamPriorities([urgent, distant], thursday)

  assert.equal(order[0]?.deckId, 1)
  assert.equal(order[1]?.deckId, 2)
  assert.ok((order[0]?.score ?? 0) > (order[1]?.score ?? 0))
  assert.equal(factor(order[0], 'attempt'), 0.4)
  assert.equal(factor(order[1], 'attempt'), 1)
  assert.equal(factor(order[0], 'credits'), 1)
  assert.equal(factor(order[1], 'credits'), 0.25)
  assert.equal(factor(order[0], 'difficulty'), 1)
  assert.equal(factor(order[1], 'difficulty'), 0.35)

  const sameCards = newCards(20)
  const lowAttempt = buildLearningPlan({
    now: thursday,
    settings: uniSettings({ examAttempt: 1, creditPoints: 6, personalDifficulty: 'mittel' }),
    cards: sameCards,
  })
  const highAttempt = buildLearningPlan({
    now: thursday,
    settings: uniSettings({ examAttempt: 3, creditPoints: 6, personalDifficulty: 'mittel' }),
    cards: sameCards,
  })
  const byAttempt = rankExamPriorities(
    [
      { deckId: 3, name: 'Erster', settings: uniSettings({ examAttempt: 1, creditPoints: 6 }), plan: lowAttempt },
      { deckId: 4, name: 'Dritter', settings: uniSettings({ examAttempt: 3, creditPoints: 6 }), plan: highAttempt },
    ],
    thursday
  )
  const third = byAttempt.find((item) => item.deckId === 4)
  const first = byAttempt.find((item) => item.deckId === 3)

  if (!third || !first) {
    throw new Error('Die Priorität wurde nicht berechnet.')
  }

  assert.equal(third.rank, 1)
  assert.ok(third.score > first.score)
  assert.ok(third.score - first.score <= 10)

  const broad = rankExamPriorities(
    [
      { deckId: 5, name: 'Wenig', settings: uniSettings({ creditPoints: 2, personalDifficulty: 'schwer' }), plan: lowAttempt },
      { deckId: 6, name: 'Viel', settings: uniSettings({ creditPoints: 8, personalDifficulty: 'schwer' }), plan: lowAttempt },
    ],
    thursday
  )
  const fewCredits = factor(broad.find((item) => item.deckId === 5), 'credits')
  const manyCredits = factor(broad.find((item) => item.deckId === 6), 'credits')
  const fewDifficulty = factor(broad.find((item) => item.deckId === 5), 'difficulty')
  const manyDifficulty = factor(broad.find((item) => item.deckId === 6), 'difficulty')

  if (
    fewCredits === undefined ||
    manyCredits === undefined ||
    fewDifficulty === undefined ||
    manyDifficulty === undefined
  ) {
    throw new Error('Ein Prioritätsfaktor fehlt.')
  }

  assert.equal(fewDifficulty, manyDifficulty)
  assert.ok(manyCredits > fewCredits)
  assert.equal(broad[0]?.deckId, 6)
})

test('the form stores a valid plan and rejects nonsense', () => {
  const now = thursday
  const saved = validateDeckPlanForm(7, form({ newCardsPerDay: '20', extraNewToday: '4' }), now)
  assert.equal(saved.ok, true)
  if (saved.ok) {
    assert.equal(saved.settings.newCardsPerDay, 20)
    assert.equal(saved.settings.extraNewToday, 4)
    assert.equal(saved.settings.extraDayStart, todayStart(now))
    assert.equal(saved.settings.uniEnabled, false)
  }

  assert.equal(validateDeckPlanForm(7, form({ newCardsPerDay: '' }), now).ok, false)
  assert.equal(validateDeckPlanForm(7, form({ newCardsPerDay: '1000' }), now).ok, false)
  assert.equal(validateDeckPlanForm(7, form({ newCardsPerDay: '-1' }), now).ok, false)
  assert.equal(validateDeckPlanForm(7, form({ goalOverride: '' }), now).ok, true)
  const zeroGoal = validateDeckPlanForm(7, form({ goalOverride: '0' }), now)
  assert.equal(zeroGoal.ok, true)
  if (zeroGoal.ok) {
    assert.equal(zeroGoal.settings.dailyGoalOverride, 0)
  }

  const roundtrip = parseGermanDate('05.12.2026')

  if (!roundtrip) {
    throw new Error('Das Datum wurde nicht gelesen.')
  }

  assert.equal(formatGermanDate(roundtrip.getTime()), '05.12.2026')
  assert.equal(parseGermanDate('31.02.2026'), null)

  const missingName = validateDeckPlanForm(7, form({ uniEnabled: true, examName: '  ' }), now)
  assert.equal(missingName.ok, false)
  if (!missingName.ok) {
    assert.equal(missingName.message, 'Bitte gib den Prüfungsnamen ein.')
  }

  const complete = validateDeckPlanForm(
    7,
    form({
      uniEnabled: true,
      examName: 'Statik',
      examDate: '20.11.2026',
      introduceBy: '05.11.2026',
      creditPoints: 6,
      examAttempt: 3,
      personalDifficulty: 'schwer',
      weekdays: [1, 3, 5],
      minutes: '45',
      goalOverride: '8',
    }),
    now
  )
  assert.equal(complete.ok, true)
  if (complete.ok) {
    assert.equal(canRankExam(complete.settings), true)
    assert.equal(complete.settings.creditPoints, 6)
    assert.equal(complete.settings.minutesPerStudyDay, 45)
    assert.deepEqual(complete.settings.studyWeekdays, [1, 3, 5])
  }
})

function todayStart(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
}

function newCards(count: number): PlanCard[] {
  return Array.from({ length: count }, () => ({
    state: State.New,
    dueAt: 0,
    introducedAt: null,
    reviewCount: 0,
    retrievability: 0,
  }))
}

function reviewCard(retrievability: number, dueAt: number): PlanCard {
  return {
    state: State.Review,
    dueAt,
    introducedAt: dueAt - 86_400_000,
    reviewCount: 1,
    retrievability,
  }
}

function uniSettings(overrides: Partial<DeckSettings> = {}): DeckSettings {
  return {
    ...defaultDeckSettings(overrides.deckId ?? 1),
    uniEnabled: true,
    examName: 'Mechanik',
    examAt: laterExam,
    creditPoints: 6,
    examAttempt: 1,
    personalDifficulty: 'mittel',
    introduceBy,
    studyWeekdays: [1, 2, 3, 4, 5],
    ...overrides,
  }
}

function savedSettings(deckId: number, overrides: Partial<DeckSettings>): DeckSettings {
  return { ...defaultDeckSettings(deckId), ...overrides, deckId }
}

function rankedDeck(
  deckId: number,
  name: string,
  input: {
    attempt: 1 | 2 | 3
    credits: number
    difficulty: 'leicht' | 'mittel' | 'schwer'
    examAt: number
    newCount: number
    introduced?: number
  }
) {
  const settings = uniSettings({
    deckId,
    examName: name,
    examAttempt: input.attempt,
    creditPoints: input.credits,
    personalDifficulty: input.difficulty,
    examAt: input.examAt,
    introduceBy: input.examAt,
  })
  const cards = [
    ...newCards(input.newCount),
    ...Array.from({ length: input.introduced ?? 0 }, () => reviewCard(0.95, input.examAt)),
  ]

  return {
    deckId,
    name,
    settings,
    plan: buildLearningPlan({ now: thursday, settings, cards }),
  }
}

function factor(
  priority: { factors: { key: string; score: number }[] } | undefined,
  key: string
): number | undefined {
  return priority?.factors.find((item) => item.key === key)?.score
}

function form(overrides: Partial<DeckPlanForm>): DeckPlanForm {
  return {
    newCardsPerDay: '5',
    extraNewToday: '0',
    uniEnabled: false,
    examName: '',
    examDate: '',
    creditPoints: null,
    examAttempt: null,
    personalDifficulty: null,
    introduceBy: '',
    weekdays: [1, 2, 3, 4, 5],
    minutes: '',
    goalOverride: '',
    ...overrides,
  }
}
