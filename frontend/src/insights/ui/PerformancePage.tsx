import { useEffect, useLayoutEffect, useState, type CSSProperties } from 'react'
import { Link } from 'react-router-dom'

import { useI18n } from '../../i18n'
import { usePrefersReducedMotion } from '../../public/usePrefersReducedMotion'
import { useTheme } from '../../public/useTheme'
import SiteFooter from '../../shell/SiteFooter'
import SiteHeader from '../../shell/SiteHeader'
import { fetchBackendPerformance, localTimeZone } from '../data/backendPerformance'
import { buildLiveSnapshot } from '../data/liveInsights'
import { loadTimetableFacts } from '../data/timetableFacts'
import { INSIGHTS_CONFIG } from '../domain/config'
import { mondayOf } from '../domain/dates'
import { pickNextAction } from '../domain/nextAction'
import {
  buildGlance,
  pomodoroPeriod,
  pomodoroThisWeek,
  quizPeriodPercent,
  sessionStacks,
  studyPeriodSummary,
} from '../domain/present'
import type { InsightsSnapshot } from '../domain/types'
import { formatDuration, previousCompareLabel } from '../domain/wording'
import CreditsSection from './CreditsSection'
import ExamSection from './ExamSection'
import HealthSection from './HealthSection'
import MetricCard from './MetricCard'
import { seriesPalette } from './palette'
import {
  chapterBundle,
  checkInSentence,
  quizBundle,
  quizHeadline,
  studyBundle,
} from './performanceBundles'
import './performance.css'

function localISODate() {
  const now = new Date()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${now.getFullYear()}-${month}-${day}`
}

export default function PerformancePage() {
  const { t } = useI18n()
  const reduced = usePrefersReducedMotion()
  const { theme } = useTheme()
  const [clockToday] = useState(localISODate)
  const [snapshot, setSnapshot] = useState<InsightsSnapshot | null>(null)

  useEffect(() => {
    let live = true
    const timeZone = localTimeZone()
    Promise.all([fetchBackendPerformance(timeZone), loadTimetableFacts()]).then(([backend, timetable]) => {
      if (!live) return
      setSnapshot(
        buildLiveSnapshot({
          today: clockToday,
          backend,
          timetable,
        }),
      )
    })
    return () => {
      live = false
    }
  }, [clockToday])

  const palette = seriesPalette(theme === 'dark')
  useSectionNavOffset()

  return (
    <>
      <a className="skip-link" href="#next-action">
        {t('performance.skip')}
      </a>
      <SiteHeader />
      <main className="performance-page" style={paletteStyle(palette)}>
        <div className="performance-wrap">
          <nav className="performance-nav" aria-label={t('performance.sections')}>
            <a href="#glance">{t('performance.glance')}</a>
            <a href="#study">{t('performance.study')}</a>
            <a href="#credits">{t('performance.credits')}</a>
            <a href="#exams">{t('performance.exams')}</a>
            {/* Health returns later as its own feature. Keep HealthSection wired below. */}
          </nav>
          <div className="title-row">
            <h1>{t('performance.title')}</h1>
          </div>
          {snapshot ? (
            <Loaded snapshot={snapshot} today={clockToday} reduced={reduced} dark={theme === 'dark'} />
          ) : (
            <Skeleton />
          )}
        </div>
      </main>
      <SiteFooter />
    </>
  )
}

function paletteStyle(palette: ReturnType<typeof seriesPalette>): CSSProperties {
  return {
    ['--series-actual' as string]: palette.actual,
    ['--series-goal' as string]: palette.goal,
    ['--series-ochre' as string]: palette.ochre,
    ['--series-slate' as string]: palette.slate,
    ['--series-ink' as string]: palette.ink,
    ['--series-band' as string]: palette.band,
    ['--chip-likely' as string]: palette.likely,
    ['--chip-likely-text' as string]: palette.likelyText,
  }
}

function Loaded({
  snapshot,
  today,
  reduced,
  dark,
}: {
  snapshot: InsightsSnapshot
  today: string
  reduced: boolean
  dark: boolean
}) {
  const { t } = useI18n()
  const glance = buildGlance(snapshot, today)
  const pomodoro = pomodoroThisWeek(snapshot, today)
  const action = pickNextAction(snapshot, today)
  const palette = seriesPalette(dark)
  const weekStart = mondayOf(today)
  const weeklyCheckIns = (snapshot.checkIns ?? []).filter((item) => item.date >= weekStart && item.date <= today)
  const linkedCheckIns = weeklyCheckIns.filter((item) => item.moduleId || item.taskId)

  return (
    <>
      <section id="glance" className="performance-section" aria-labelledby="glance-title">
        <h2 id="glance-title">{t('performance.glanceTitle')}</h2>
        <p className="section-lead">{t('performance.glanceLead')}</p>
        <div className="glance-grid">
          <Tile label={t('performance.studyTimeWeek')} value={formatDuration(glance.focusMinutes)} sentence={glance.focusSentence} />
          <Tile
            label={t('performance.focusSessions')}
            value={String(glance.sessions)}
            unit={t('performance.sessionsUnit')}
            sentence={checkInSentence(t, glance.sessionsSentence, weeklyCheckIns.length, linkedCheckIns.length)}
          />
          <Tile
            label={t('performance.chaptersRead')}
            value={String(glance.chaptersDone)}
            unit={t('performance.doneUnit')}
            sentence={glance.chaptersSentence}
          />
          <Tile
            label={t('performance.nextExam')}
            value={String(glance.nextExamDays)}
            unit={t('performance.daysUnit')}
            sentence={glance.nextExamSentence}
          />
        </div>
        <article className="next-action" id="next-action" tabIndex={-1}>
          <h3 className="card-label">{t('performance.nextAction')}</h3>
          <p>{action.message}</p>
          <Link className="button button-solid" to="/timer">
            {t('performance.startMin', { count: action.minutes })}
          </Link>
        </article>
        <a className="section-link" href="#study">
          {t('performance.seeDetails')}
        </a>
      </section>

      <section id="study" className="performance-section" aria-labelledby="study-title">
        <h2 id="study-title">{t('performance.study')}</h2>
        <p className="section-lead">{glance.lightWeekSentence}</p>
        <div className="card-grid">
          <MetricCard
            cardId="study-time"
            label={t('performance.studyTime')}
            value={formatDuration(glance.focusMinutes)}
            sentence={glance.focusSentence}
            kinds={['donut', 'bar', 'line']}
            defaultKind="bar"
            defaultPeriod="term"
            reduced={reduced}
            palette={palette}
            details={t('performance.studyDetails')}
            build={(period, compare) => {
              const summary = studyPeriodSummary(snapshot, today, period)
              return {
                ...studyBundle(snapshot, today, period, compare),
                value: formatDuration(summary.minutes),
                headlineUnit: '',
                sentence: summary.sentence,
              }
            }}
          />
          <MetricCard
            cardId="sessions"
            label={t('performance.pomodoroFocus')}
            value={String(pomodoro.total)}
            unit={t('performance.sessionsUnit')}
            sentence={pomodoro.sentence}
            kinds={['bar', 'line']}
            defaultKind="bar"
            defaultPeriod="term"
            reduced={reduced}
            palette={palette}
            details={t('performance.pomodoroDetails')}
            build={(period) => {
              const focus = pomodoroPeriod(snapshot, today, period)
              return {
                points: [],
                slices: [],
                stacks: sessionStacks(snapshot, today, period),
                value: String(focus.total),
                unit: t('performance.sessionsUnit'),
                sentence: focus.sentence,
                actualLabel: t('performance.finished'),
                goalLabel: t('performance.goal'),
                previousLabel: previousCompareLabel(period),
              }
            }}
          />
          <MetricCard
            cardId="chapters"
            label={t('performance.chaptersRead')}
            value={String(glance.chaptersDone)}
            unit={t('performance.doneUnit')}
            sentence={glance.chaptersSentence}
            kinds={['donut', 'bar']}
            defaultKind="donut"
            defaultPeriod="term"
            reduced={reduced}
            palette={palette}
            details={t('performance.chaptersDetails')}
            build={() => chapterBundle(snapshot, t)}
          />
          <MetricCard
            cardId="quiz"
            label={t('performance.quizAccuracy')}
            value={quizHeadline(snapshot)}
            unit="%"
            sentence={snapshot.dailyQuiz.length === 0 ? t('performance.quizEmpty') : t('performance.quizLead')}
            kinds={['line', 'bar']}
            defaultKind="line"
            defaultPeriod="term"
            reduced={reduced}
            palette={palette}
            details={t('performance.quizDetails', { count: INSIGHTS_CONFIG.QUIZ_MIN_QUESTIONS })}
            build={(period) => {
              const percent = quizPeriodPercent(snapshot, today, period)
              const when =
                period === 'day'
                  ? t('performance.whenToday')
                  : period === 'week'
                    ? t('performance.whenWeek')
                    : t('performance.whenTerm')
              return {
                ...quizBundle(snapshot, today, period, t),
                value: percent == null ? '—' : String(percent),
                unit: '%',
                sentence:
                  percent == null
                    ? t('performance.quizNone', { when })
                    : t('performance.quizSoFar', { when }),
              }
            }}
          />
        </div>
      </section>

      <CreditsSection snapshot={snapshot} today={today} reduced={reduced} palette={palette} />
      <ExamSection snapshot={snapshot} today={today} reduced={reduced} palette={palette} />
      {/* Health and fitness remain available via HealthSection so the section can return later. */}
      {false ? <HealthSection snapshot={snapshot} today={today} reduced={reduced} palette={palette} /> : null}
    </>
  )
}

function Tile({
  label,
  value,
  unit,
  sentence,
}: {
  label: string
  value: string
  unit?: string
  sentence: string
}) {
  return (
    <article className="glance-tile">
      <h3 className="insight-kicker">{label}</h3>
      <p className="insight-value">
        {value}
        {unit ? <span className="insight-unit">{unit}</span> : null}
      </p>
      <p className="insight-sentence">{sentence}</p>
    </article>
  )
}

function Skeleton() {
  const { t } = useI18n()
  return (
    <div aria-busy="true" aria-live="polite">
      <p className="sr-only">{t('performance.loading')}</p>
      <div className="glance-grid">
        <div className="skeleton" />
        <div className="skeleton" />
        <div className="skeleton" />
        <div className="skeleton" />
      </div>
      <div className="skeleton" style={{ marginTop: 16, minHeight: '6rem' }} />
      <div className="card-grid" style={{ marginTop: 24 }}>
        <div className="skeleton skeleton-chart" />
        <div className="skeleton skeleton-chart" />
      </div>
    </div>
  )
}

function useSectionNavOffset() {
  useLayoutEffect(() => {
    const nav = document.querySelector('.performance-nav')
    if (!nav) return
    const apply = () => {
      document.documentElement.style.setProperty('--section-nav-h', `${nav.getBoundingClientRect().height}px`)
    }
    apply()
    const observer = new ResizeObserver(apply)
    observer.observe(nav)
    return () => observer.disconnect()
  }, [])
}
