import { FEATURE_MENU, type FeatureOption } from '../dashboard/dashboardHub'
import { t } from '../i18n/translate'

export const GUIDE_KICKER = 'The desk'
export const GUIDE_TITLE = 'What you can do here'
export const GUIDE_LEAD =
  'Focus is a quiet desk for studying. You set a timer, put distracting thoughts somewhere safe, note how your energy is, and look back at the week. The timer works without an account. Notes are kept when you sign in.'
export const GUIDE_SOON_TITLE = 'Not in the app yet'

export type FeatureCopy = {
  summary: string
  alt: string | null
}

const SOON = 'Not built yet. Choosing it on the menu says it is coming soon.'

export const FEATURE_COPY: Record<string, FeatureCopy> = {
  pomodoro: {
    summary:
      'A timer for one stretch of work, or a short break. Choose 15, 30, 45, or 60 minutes, or type your own length. Press start and the clock counts down. You can use a round clock or plain numbers.',
    alt: 'The Focus timer set for 25 minutes of work, with the round clock, the length controls, and the start button. The times are a demo, not a real study session.',
  },
  performance: {
    summary:
      'Charts of your study hours, tasks, exams, and check-ins. A new account starts at zero. The figures come from Pomodoro, the timetable, notes, and check-in.',
    alt: 'The Performance page with study charts. A new account shows zeros until there is real study data.',
  },
  notes: {
    summary:
      'A shelf for the files you study, such as text, pictures, PDFs, Word documents, and PowerPoint files. Sign in to upload them, group them by topic, and open one to read. Guests can look at the page. Files stay on an account.',
    alt: 'A demo note named chemistry-review.txt, open on the notes page, with a short made-up line about photosynthesis.',
  },
  'brain-dump': {
    summary:
      'A box for thoughts that show up while you work. Type one and save it. Later you can turn it into a task, keep it as a note, or throw it away. Without an account, these stay in this browser.',
    alt: 'The brain dump inbox with three made-up study thoughts. One has been turned into a task.',
  },
  'check-in': {
    summary:
      'A few seconds before you start. Pick low, okay, or great energy. A mood and a note are optional. Focus suggests a session length that matches your energy, and a task from your brain dump when one fits.',
    alt: 'A check-in with energy set to great and a suggestion to start 25 minutes. The note is fake demo text.',
  },
  reflection: {
    summary:
      'A short look at the week. You can say what went well, what was hard, and one small thing to try next. The page also gathers focus time, brain dump, and check-ins from that week.',
    alt: 'A weekly reflection with short demo answers filled in: what went well, what was hard, and what to try next.',
  },
  timetable: { summary: 'Plan your week, review learning blocks and progress, and start linked flashcard decks. Your calendar changes only when you confirm a plan.', alt: null },
  study: {
    summary:
      'Keep your modules, credits, and semester plan in one place. Progress stays in this browser and is not linked to an account.',
    alt: null,
  },
  flashcards: {
    summary:
      'Open decks, review cards, and keep learning progress from the mobile backup. Flashcards stay in this browser.',
    alt: null,
  },
  quiz: { summary: SOON, alt: null },
  chat: { summary: SOON, alt: null },
}

const FEATURE_KEYS: Record<string, { summary: string; alt: string | null }> = {
  pomodoro: { summary: 'home.pomodoroSummary', alt: 'home.pomodoroAlt' },
  performance: { summary: 'home.performanceSummary', alt: 'home.performanceAlt' },
  notes: { summary: 'home.notesSummary', alt: 'home.notesAlt' },
  'brain-dump': { summary: 'home.brainDumpSummary', alt: 'home.brainDumpAlt' },
  'check-in': { summary: 'home.checkInSummary', alt: 'home.checkInAlt' },
  reflection: { summary: 'home.reflectionSummary', alt: 'home.reflectionAlt' },
  timetable: { summary: 'home.timetableSummary', alt: null },
  study: { summary: 'home.studySummary', alt: null },
  flashcards: { summary: 'home.flashcardsSummary', alt: null },
  quiz: { summary: 'home.soonSummary', alt: null },
  chat: { summary: 'home.soonSummary', alt: null },
}

export type GuideFeature = FeatureOption & {
  summary: string
  alt: string | null
  comingSoon: boolean
}

export function describeFeatures(menu: readonly FeatureOption[] = FEATURE_MENU): GuideFeature[] {
  return menu.map((item) => {
    const copy = FEATURE_KEYS[item.id]
    if (!copy) throw new Error(`Missing homepage copy for ${item.id}`)
    const comingSoon = !item.available
    return {
      ...item,
      label: featureLabel(item.id, item.label),
      summary: t(copy.summary),
      alt: comingSoon || !copy.alt ? null : t(copy.alt),
      comingSoon,
    }
  })
}

function featureLabel(id: string, fallback: string) {
  const keys: Record<string, string> = {
    pomodoro: 'dashboard.pomodoro',
    timetable: 'dashboard.timetable',
    study: 'dashboard.study',
    flashcards: 'dashboard.flashcards',
    performance: 'dashboard.performance',
    notes: 'dashboard.notes',
    'brain-dump': 'dashboard.brainDump',
    'check-in': 'dashboard.checkIn',
    reflection: 'dashboard.reflection',
    quiz: 'dashboard.quiz',
    chat: 'dashboard.chat',
  }
  return keys[id] ? t(keys[id]) : fallback
}
