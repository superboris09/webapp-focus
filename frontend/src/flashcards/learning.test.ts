import { describe, expect, it } from 'vitest'
import { fsrs } from 'ts-fsrs'
import { backupFixture } from './testFixtures'
import { applyStudyCommand, learningQueue, learningStats, liveSchedules, seedLearning, studyPlan, type LearningDeck, type LearningCounters, type StudyCommand } from './learning'
import { localDayBounds } from './mobile/learning/day'
import { settleStudyRating } from './mobile/learning/follow-up'
import type { ReviewRating } from './mobile/learning/reviews'

export const STUDY_NOW = new Date(2026, 11, 13, 12).getTime()
export function studyFixture(now = STUDY_NOW) {
  const b = backupFixture()
  for (const settings of b.settings) { settings.extraNewToday = 0; settings.extraDayStart = null }
  for (const schedule of b.schedules) {
    schedule.dueAt = now - 1000
    if (schedule.state !== 0) { schedule.lastReviewAt = now - 86400000; schedule.introducedAt = now - 864000000 }
  }
  return b
}
type WithoutRevision<T> = T extends unknown ? Omit<T, 'expectedRevision'> : never
function run(state: LearningDeck, input: WithoutRevision<StudyCommand>, counters: LearningCounters, now = STUDY_NOW) {
  return applyStudyCommand(state, { ...input, expectedRevision: state.revision } as StudyCommand, now, counters)
}
const counters = (): LearningCounters => ({ importId: 'test', reviewId: 5, sessionId: 2 })

describe('Source-derived FSRS and session rules', () => {
  it.each([0, 1, 2, 3].flatMap(state => [1, 2, 3, 4].map(rating => [state, rating])))('uses ts-fsrs 5.4.2 unchanged for state %i and rating %i', (state, rating) => {
    const snapshot = studyFixture().schedules[state]
    const scheduler = fsrs({ request_retention: 0.9, enable_fuzz: false, enable_short_term: true, learning_steps: ['1m', '10m'], relearning_steps: ['10m'] })
    const expected = scheduler.next({ due: new Date(snapshot.dueAt), stability: snapshot.stability, difficulty: snapshot.difficulty,
      elapsed_days: snapshot.elapsedDays, scheduled_days: snapshot.scheduledDays, learning_steps: snapshot.learningSteps,
      reps: snapshot.reps, lapses: snapshot.lapses, state: snapshot.state,
      last_review: snapshot.lastReviewAt === null ? undefined : new Date(snapshot.lastReviewAt) }, new Date(STUDY_NOW), rating).card
    const result = settleStudyRating({ snapshot, introducedAt: snapshot.introducedAt, wasNew: state === 0,
      followUpPending: false, rating: rating as ReviewRating, now: new Date(STUDY_NOW) })
    expect(result.snapshot).toMatchObject({ stability: expected.stability, difficulty: expected.difficulty,
      elapsedDays: expected.elapsed_days, scheduledDays: expected.scheduled_days, learningSteps: expected.learning_steps,
      reps: expected.reps, lapses: expected.lapses, state: expected.state, lastReviewAt: expected.last_review?.getTime() ?? null })
    if (state !== 0) expect(result.snapshot.dueAt).toBe(expected.due.getTime())
  })
  it('only pulls a new graduated card to the next local midnight; preserves short steps and imported completed flags', () => {
    const s = studyFixture().schedules[0]
    const grade = (rating: ReviewRating, time: number, snapshot = s, pending = false) => settleStudyRating({ snapshot,
      introducedAt: snapshot.introducedAt, wasNew: snapshot.state === 0, followUpPending: pending, rating, now: new Date(time) })
    const easy = grade(4, STUDY_NOW)
    expect(easy.snapshot.dueAt).toBe(localDayBounds(new Date(STUDY_NOW)).end)
    expect(easy.followUpPending).toBe(true)
    const again = grade(1, STUDY_NOW)
    expect(again.snapshot.dueAt).toBe(STUDY_NOW + 60000)
    const nextDay = grade(3, easy.snapshot.dueAt, { ...s, ...easy.snapshot, introducedAt: STUDY_NOW }, true)
    expect(nextDay.followUpPending).toBe(false)
    const old = studyFixture().schedules[2]
    expect(grade(4, STUDY_NOW, old).followUpPending).toBe(false)
  })
  it('keeps new-card order and due-card priority; does not change original schedules on opening', () => {
    const b = studyFixture(), before = JSON.stringify(b)
    const state = seedLearning('test', b, 1), queue = learningQueue(state, STUDY_NOW)
    expect(queue.due.map(row => row.id)).toEqual([2, 3])
    expect(queue.fresh.map(row => row.id)).toEqual([1])
    const opened = run(state, { kind: 'start', visitId: 'v', scope: 'mixed' }, counters()).state
    expect(opened.visit?.currentCardId).toBe(2)
    expect(opened.updates).toEqual([]); expect(opened.reviews).toEqual([]); expect(opened.sessions).toEqual([])
    expect(JSON.stringify(b)).toBe(before)
  })
  it('counts imported introductions against today’s cap and expires extra cards at local midnight', () => {
    const b = studyFixture(), bounds = localDayBounds(new Date(STUDY_NOW))
    b.settings[0].newCardsPerDay = 0; b.settings[0].extraNewToday = 1; b.settings[0].extraDayStart = bounds.start
    const s = seedLearning('test', b, 1)
    expect(learningQueue(s, STUDY_NOW).fresh).toHaveLength(1)
    expect(learningQueue(s, bounds.end).fresh).toHaveLength(0)
    s.base.schedules[1].introducedAt = STUDY_NOW - 10
    expect(learningQueue(s, STUDY_NOW).fresh).toHaveLength(0)
    expect(learningQueue(s, STUDY_NOW).due).toHaveLength(2)
  })
  it('does not turn planning weekdays, daily goals or minute budgets into a different daily limit', () => {
    const b = studyFixture(); Object.assign(b.settings[0], { newCardsPerDay: 0, dailyGoalOverride: 999, studyWeekdays: [], minutesPerStudyDay: 1 })
    const stats = learningStats(seedLearning('test', b, 1), STUDY_NOW)
    expect(stats.newAvailable).toBe(0); expect(stats.limit).toBe(0); expect(stats.dueNow).toBe(2)
  })
  it('distinguishes due later today from due now without reviewing early', () => {
    const s = seedLearning('test', studyFixture(), 1)
    s.base.schedules[1].dueAt = STUDY_NOW + 60000; s.base.schedules[2].dueAt = STUDY_NOW + 120000
    expect(learningStats(s, STUDY_NOW)).toMatchObject({ dueNow: 0, dueToday: 2 })
    expect(learningQueue(s, STUDY_NOW).due).toHaveLength(0)
  })
  it('requires reveal, saves a rating once, preserves every untouched imported card and snapshot', () => {
    const base = seedLearning('test', studyFixture(), 1), original = structuredClone(base)
    const started = run(base, { kind: 'start', visitId: 'v', scope: 'review' }, counters()).state
    const bad = { kind: 'rate', expectedRevision: started.revision, visitId: 'v', actionId: 'a', cardId: 2, rating: 3 } as const
    expect(() => applyStudyCommand(started, bad, STUDY_NOW, counters())).toThrow()
    const revealed = run(started, { kind: 'reveal', visitId: 'v' }, counters()).state
    const command = { ...bad, expectedRevision: revealed.revision }
    const result = applyStudyCommand(revealed, command, STUDY_NOW, counters())
    expect(result.state.reviews).toHaveLength(1); expect(result.state.sessions).toHaveLength(1)
    expect(result.state.sessions[0].cardIds).toEqual([2]); expect(result.state.base).toEqual(original.base)
    expect(liveSchedules(result.state).find(row => row.cardId === 3)).toEqual(original.base.schedules[2])
    expect(applyStudyCommand(result.state, command, STUDY_NOW, result.counters).state).toBe(result.state)
  })
  it('preserves revealed answer, visit identity and failure counts across pause/resume', () => {
    let s = run(seedLearning('test', studyFixture(), 1), { kind: 'start', visitId: 'v', scope: 'new' }, counters()).state
    s = run(s, { kind: 'reveal', visitId: 'v' }, counters()).state
    const old = structuredClone(s.visit)
    s = run(s, { kind: 'pause', visitId: 'v' }, counters()).state
    s = run(s, { kind: 'resume', visitId: 'v' }, counters()).state
    expect(s.visit).toEqual(old); expect(s.sessions).toEqual([])
  })
  it('waits for real short-step due times and pauses repetitions after three failures in one visit', () => {
    const b = studyFixture(); b.cards = [b.cards[0]]; b.schedules = [b.schedules[0]]; b.reviews = []; b.studySessions = []
    let now = STUDY_NOW, ids = counters()
    let s = run(seedLearning('test', b, 1), { kind: 'start', visitId: 'v', scope: 'new' }, ids, now).state
    for (let attempt = 0; attempt < 3; attempt++) {
      s = run(s, { kind: 'reveal', visitId: 'v' }, ids, now).state
      const result = applyStudyCommand(s, { kind: 'rate', expectedRevision: s.revision, visitId: 'v', actionId: `a${attempt}`, cardId: 1, rating: 1 }, now, ids)
      s = result.state; ids = result.counters
      expect(s.sessions).toHaveLength(1); expect(s.sessions[0].cardIds).toEqual([1])
      if (attempt < 2) expect(studyPlan(s, now).mode).toBe('waiting')
      now = liveSchedules(s)[0].dueAt
      s = run(s, { kind: 'refresh', visitId: 'v' }, ids, now).state
    }
    expect(studyPlan(s, now).mode).toBe('done'); expect(studyPlan(s, now).repeatsPaused).toBe(true)
    expect(s.reviews).toHaveLength(3); expect(s.visit?.failures).toEqual([[1, 3]])
    expect(liveSchedules(s)[0].dueAt).toBe(now)
  })
})
