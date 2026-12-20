import { addDays, eachDate } from '../domain/dates'
import type {
  Chapter,
  ChapterStatus,
  DailyQuizRollup,
  DailyStudyRollup,
  HealthDay,
  InsightsSnapshot,
  WeeklyGoal,
} from '../domain/types'

/**
 * Sample student snapshot. The live Performance tab does not load this.
 * To bring the demo back: point PerformancePage at DemoInsightsSource, which
 * returns DEMO_SNAPSHOT, and render SampleBanner plus the Demo data tag from
 * frontend/src/insights/ui/demoBanner.tsx.
 */
/** The sample student is scored on this calendar day. */
export const DEMO_TODAY = '2026-11-16'
const TERM_START = '2026-08-24'
const TERM_END = '2026-12-26'

function fill(dates: string[], minutes: number) {
  if (dates.length === 0 || minutes <= 0) return []
  const base = Math.floor(minutes / dates.length)
  let extra = minutes - base * dates.length
  return dates.map((date) => {
    const add = extra > 0 ? 1 : 0
    extra -= add
    return [date, base + add] as const
  })
}

function sessionsFor(minutes: number) {
  if (minutes <= 0) return 0
  return Math.max(1, Math.round(minutes / 25))
}

/**
 * Split a day's session total into finished and ended-early.
 * The two parts always add back to `total`, which is the previous session count.
 */
export function splitSessions(total: number, date: string) {
  if (total <= 0) return { finished: 0, leftEarly: 0 }
  const day = Number(date.slice(8, 10))
  let leftEarly = 0
  if (total >= 2 && day % 3 === 1) leftEarly = 1
  else if (total === 1 && day % 6 === 0) leftEarly = 1
  return { finished: total - leftEarly, leftEarly }
}

function studyRows(moduleId: string, blocks: Array<[string, string, number]>): DailyStudyRollup[] {
  const rows: DailyStudyRollup[] = []
  for (const [start, end, minutes] of blocks) {
    for (const [date, share] of fill(eachDate(start, end), minutes)) {
      if (share <= 0) continue
      const split = splitSessions(sessionsFor(share), date)
      rows.push({
        date,
        moduleId,
        focusMinutes: share,
        sessionsCompleted: split.finished,
        sessionsLeftEarly: split.leftEarly,
      })
    }
  }
  return rows
}

function chapterSet(moduleId: string, done: number, inProgress: number, notStarted: number, titles: string[]): Chapter[] {
  const statuses: ChapterStatus[] = [
    ...Array.from({ length: done }, () => 'done' as const),
    ...Array.from({ length: inProgress }, () => 'in_progress' as const),
    ...Array.from({ length: notStarted }, () => 'not_started' as const),
  ]
  return statuses.map((status, index) => ({
    id: `${moduleId}-ch-${index + 1}`,
    moduleId,
    title: titles[index] ?? `Chapter ${index + 1}`,
    order: index + 1,
    status,
  }))
}

const bioTitles = [
  'Chapter 1: Cells',
  'Chapter 2: Membranes',
  'Chapter 3: Metabolism',
  'Chapter 4: Genetics',
  'Chapter 5: Evolution',
  'Chapter 6: Ecology',
  'Chapter 7: Physiology',
  'Chapter 8: Review',
]

const historyTitles = [
  'Chapter 1: Sources',
  'Chapter 2: Early modern Europe',
  'Chapter 3: The long nineteenth century',
  'Chapter 4: Cities',
  'Chapter 5: Empire',
  'Chapter 6: War',
  'Chapter 7: Rights',
  'Chapter 8: Memory',
  'Chapter 9: Environment',
  'Chapter 10: Review',
]

/**
 * Minute blocks are exact.
 * Biology 95 h, 30 h in the last 14 days (Nov 3–16), 16 h in the last 7.
 * Chemistry 60 h, 24 h in the last 14 days, 13 h in the last 7.
 * History 30 h, 7 h in the last 14 days, 4 h in the last 7.
 * The week of 5 Oct is the light week. Research methods has no exam.
 */
const dailyStudy: DailyStudyRollup[] = [
  ...studyRows('bio', [
    [TERM_START, '2026-10-04', 1602],
    ['2026-10-05', '2026-10-11', 30],
    ['2026-10-12', '2026-10-19', 1068],
    ['2026-10-20', '2026-11-02', 1200],
    ['2026-11-03', '2026-11-09', 840],
    ['2026-11-10', '2026-11-15', 900],
    [DEMO_TODAY, DEMO_TODAY, 60],
  ]),
  ...studyRows('chem', [
    [TERM_START, '2026-10-04', 852],
    ['2026-10-05', '2026-10-11', 20],
    ['2026-10-12', '2026-10-19', 568],
    ['2026-10-20', '2026-11-02', 720],
    ['2026-11-03', '2026-11-09', 660],
    ['2026-11-10', '2026-11-15', 750],
    [DEMO_TODAY, DEMO_TODAY, 30],
  ]),
  ...studyRows('hist', [
    [TERM_START, '2026-10-04', 678],
    ['2026-10-05', '2026-10-11', 10],
    ['2026-10-12', '2026-10-19', 452],
    ['2026-10-20', '2026-11-02', 240],
    ['2026-11-03', '2026-11-09', 180],
    ['2026-11-10', '2026-11-15', 240],
  ]),
  ...studyRows('methods', [[TERM_START, '2026-09-30', 1200]]),
]

const dailyQuiz: DailyQuizRollup[] = [
  { date: '2026-10-20', moduleId: 'bio', questionsAnswered: 10, questionsCorrect: 8 },
  { date: '2026-10-27', moduleId: 'bio', questionsAnswered: 10, questionsCorrect: 8 },
  { date: '2026-11-03', moduleId: 'bio', questionsAnswered: 10, questionsCorrect: 8 },
  { date: '2026-11-10', moduleId: 'bio', questionsAnswered: 10, questionsCorrect: 8 },
  { date: DEMO_TODAY, moduleId: 'bio', questionsAnswered: 10, questionsCorrect: 9 },
  { date: '2026-10-20', moduleId: 'chem', questionsAnswered: 10, questionsCorrect: 6 },
  { date: '2026-11-03', moduleId: 'chem', questionsAnswered: 10, questionsCorrect: 6 },
  { date: '2026-11-10', moduleId: 'chem', questionsAnswered: 10, questionsCorrect: 7 },
  { date: DEMO_TODAY, moduleId: 'chem', questionsAnswered: 10, questionsCorrect: 7 },
  { date: '2026-10-27', moduleId: 'hist', questionsAnswered: 10, questionsCorrect: 5 },
  { date: '2026-11-10', moduleId: 'hist', questionsAnswered: 10, questionsCorrect: 5 },
]

const goals: WeeklyGoal[] = []
for (let day = TERM_START; day <= DEMO_TODAY; day = addDays(day, 7)) {
  goals.push({ weekStart: day, focusMinutesGoal: 15 * 60 })
}

const moods: HealthDay['mood'][] = ['good', 'okay', 'good', 'okay', 'low', 'okay', 'good']
const health: HealthDay[] = eachDate('2026-11-03', DEMO_TODAY).map((date, index) => ({
  date,
  sleepMinutes: 372 + ((index * 37) % 109),
  steps: 7000 + (index % 5) * 400,
  calories: 2200 + (index % 4) * 50,
  waterMl: 1600 + (index % 3) * 100,
  mood: moods[index % moods.length],
}))

export const DEMO_SNAPSHOT: InsightsSnapshot = {
  schemaVersion: 1,
  isDemo: true,
  generatedAt: '2026-11-16T08:00:00.000Z',
  term: {
    id: 'term-2026-autumn',
    name: 'Autumn 2026',
    start: TERM_START,
    end: TERM_END,
    creditsTarget: 30,
  },
  modules: [
    {
      id: 'bio',
      name: 'Biology',
      ects: 5,
      priority: 'high',
      status: 'in_progress',
      exam: { date: addDays(DEMO_TODAY, 24) },
    },
    {
      id: 'chem',
      name: 'Chemistry',
      ects: 6,
      priority: 'med',
      status: 'in_progress',
      exam: { date: addDays(DEMO_TODAY, 35) },
    },
    {
      id: 'hist',
      name: 'History',
      ects: 5,
      priority: 'low',
      status: 'in_progress',
      exam: { date: addDays(DEMO_TODAY, 40) },
    },
    { id: 'methods', name: 'Research methods', ects: 14, priority: 'med', status: 'done' },
  ],
  chapters: [
    ...chapterSet('bio', 5, 2, 1, bioTitles),
    ...chapterSet(
      'chem',
      8,
      6,
      6,
      Array.from({ length: 20 }, (_, index) => `Chapter ${index + 1}: Chemistry topic`),
    ),
    ...chapterSet('hist', 2, 2, 6, historyTitles),
    ...chapterSet(
      'methods',
      6,
      0,
      0,
      Array.from({ length: 6 }, (_, index) => `Chapter ${index + 1}: Methods`),
    ),
  ],
  dailyStudy,
  dailyQuiz,
  goals,
  health,
}
