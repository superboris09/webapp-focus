import { useEffect, useId, useLayoutEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import { useI18n } from '../../i18n'
import { t as translate } from '../../i18n/translate'
import { usePrefersReducedMotion } from '../../public/usePrefersReducedMotion'
import { useTheme } from '../../public/useTheme'
import SiteFooter from '../../shell/SiteFooter'
import SiteHeader from '../../shell/SiteHeader'
import { INSIGHTS_CONFIG } from '../domain/config'
import { VERDICT_LABEL } from '../domain/examRecommendation'
import { mondayOf } from '../domain/dates'
import { pickNextAction } from '../domain/nextAction'
import {
  buildGlance,
  chapterSlices,
  creditModel,
  examModels,
  focusShare,
  healthModel,
  healthSeries,
  pomodoroPeriod,
  quizPeriodPercent,
  studyPeriodSummary,
  periodGoalHours,
  periodRange,
  pomodoroThisWeek,
  quizSeries,
  readinessRows,
  sessionStacks,
  studyPoints,
  weeklyNeedModel,
  type ExamModel,
  type SeriesPoint,
} from '../domain/present'
import type { InsightsSnapshot, Verdict } from '../domain/types'
import {
  caloriesSentence,
  formatDuration,
  formatHours,
  MOOD_LABEL,
  previousCompareLabel,
  sleepSentence,
  stepsSentence,
  waterSentence,
  type Period,
} from '../domain/wording'
import { fetchBackendPerformance, localTimeZone } from '../data/backendPerformance'
import { buildLiveSnapshot } from '../data/liveInsights'
import { readTimetableFacts } from '../data/timetableFacts'
import InsightChart, {
  ExamChart,
  formatTick,
  legendFor,
  type ChartKind,
  type ChartPoint,
  type ChartSlice,
  type ChartTopic,
  type CompareMode,
  type ExamPoint,
  type StackPoint,
} from './InsightChart'
import { seriesPalette, TONES } from './palette'
import Tabs from './Tabs'
import { useStoredChoice, useStoredFlag } from './useStored'
import './performance.css'

const PERIODS: Period[] = ['day', 'week', 'term']
const COMPARES: CompareMode[] = ['none', 'goal', 'previous']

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
    fetchBackendPerformance(timeZone).then((backend) => {
      if (!live) return
      setSnapshot(
        buildLiveSnapshot({
          today: clockToday,
          backend,
          timetable: readTimetableFacts(),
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
            {/* Health returns later as its own feature. Keep the section code below. */}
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
            sentence={checkInSentence(
              t,
              glance.sessionsSentence,
              (snapshot.checkIns ?? []).filter((item) => item.date >= mondayOf(today) && item.date <= today).length,
              (snapshot.checkIns ?? []).filter(
                (item) => item.date >= mondayOf(today) && item.date <= today && (item.moduleId || item.taskId),
              ).length,
            )}
          />
          <Tile label={t('performance.chaptersRead')} value={String(glance.chaptersDone)} unit={t('performance.doneUnit')} sentence={glance.chaptersSentence} />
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
            sentence={
              snapshot.dailyQuiz.length === 0
                ? t('performance.quizEmpty')
                : t('performance.quizLead')
            }
            kinds={['line', 'bar']}
            defaultKind="line"
            defaultPeriod="term"
            reduced={reduced}
            palette={palette}
            details={t('performance.quizDetails', { count: INSIGHTS_CONFIG.QUIZ_MIN_QUESTIONS })}
            build={(period) => {
              const percent = quizPeriodPercent(snapshot, today, period)
              const when = period === 'day' ? t('performance.whenToday') : period === 'week' ? t('performance.whenWeek') : t('performance.whenTerm')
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
      {/* Health and fitness stay in this file so the section can return later. */}
      {false ? <HealthSection snapshot={snapshot} today={today} reduced={reduced} palette={palette} /> : null}
    </>
  )
}

function checkInSentence(
  t: (key: string, params?: Record<string, string | number>) => string,
  sentence: string,
  count: number,
  linked = 0,
) {
  const base = count <= 0 ? `${sentence} ${t('performance.checkInsZero')}` : `${sentence} ${t('performance.checkIns', { count })}`
  if (linked <= 0) return base
  if (linked === 1) return `${base} ${t('performance.linkedOne')}`
  return `${base} ${t('performance.linkedMany', { count: linked })}`
}

function Tile({ label, value, unit, sentence }: { label: string; value: string; unit?: string; sentence: string }) {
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

interface Bundle {
  points: ChartPoint[]
  slices: ChartSlice[]
  topics?: ChartTopic[]
  labels?: string[]
  stacks?: StackPoint[]
  sentence?: string
  value?: string
  /** Unit beside the key number. Empty when `value` already includes it. */
  headlineUnit?: string
  unit: string
  actualLabel: string
  goalLabel: string
  previousLabel: string
}

function headlineUnit(bundle: Bundle, fallback?: string) {
  return bundle.headlineUnit !== undefined ? bundle.headlineUnit : fallback
}

function toPoints(points: SeriesPoint[]): ChartPoint[] {
  return points.map((point) => ({
    label: point.label,
    actual: point.actual,
    goal: point.goal,
    previous: point.previous,
    inProgress: point.inProgress,
  }))
}

function studyBundle(snapshot: InsightsSnapshot, today: string, period: Period, compare: CompareMode): Bundle {
  const range = periodRange(snapshot, today, period)
  const previousLabel = previousCompareLabel(period)
  let slices = focusShare(snapshot, today, period)
  if (compare === 'goal') {
    const actual = sumHours(snapshot, range.start, range.end)
    slices = [
      { label: translate('performance.actual'), value: actual },
      { label: translate('performance.goal'), value: periodGoalHours(snapshot, today, period) },
    ]
  } else if (compare === 'previous' && range.previousStart && range.previousEnd) {
    slices = [
      { label: translate('performance.thisPeriod'), value: sumHours(snapshot, range.start, range.end) },
      { label: previousLabel, value: sumHours(snapshot, range.previousStart, range.previousEnd) },
    ]
  }
  return {
    points: toPoints(studyPoints(snapshot, today, period)),
    slices,
    unit: 'h',
    actualLabel: translate('performance.actual'),
    goalLabel: translate('performance.goal'),
    previousLabel,
  }
}

function sumHours(snapshot: InsightsSnapshot, start: string, end: string) {
  return (
    snapshot.dailyStudy
      .filter((row) => row.date >= start && row.date <= end)
      .reduce((sum, row) => sum + row.focusMinutes, 0) / 60
  )
}

function chapterBundle(snapshot: InsightsSnapshot, t: (key: string) => string): Bundle {
  const slices = chapterSlices(snapshot)
  return {
    points: slices.map((slice) => ({ label: slice.label, actual: slice.value, goal: null, previous: null })),
    slices,
    unit: '',
    actualLabel: t('performance.chapters'),
    goalLabel: t('performance.goal'),
    previousLabel: t('performance.earlier'),
  }
}

function quizHeadline(snapshot: InsightsSnapshot) {
  let answered = 0
  let correct = 0
  for (const row of snapshot.dailyQuiz) {
    answered += row.questionsAnswered
    correct += row.questionsCorrect
  }
  if (answered === 0) return '0'
  return String(Math.round((correct / answered) * 100))
}

function quizBundle(snapshot: InsightsSnapshot, today: string, period: Period, t: (key: string) => string): Bundle {
  const series = quizSeries(snapshot, today, period)
  return {
    points: [],
    slices: [],
    labels: series[0]?.points.map((point) => point.label) ?? [],
    topics: series.map((topic, index) => ({
      name: topic.name,
      tone: TONES[index % TONES.length],
      values: topic.points.map((point) => point.value),
      previous: topic.points.map((point) => point.previous),
    })),
    unit: '%',
    actualLabel: t('performance.accuracy'),
    goalLabel: t('performance.goal'),
    previousLabel: previousCompareLabel(period),
  }
}

function MetricCard({
  cardId,
  label,
  value,
  unit,
  sentence,
  kinds,
  defaultKind,
  defaultPeriod,
  reduced,
  palette,
  details,
  summary,
  build,
  extra,
}: {
  cardId: string
  label: string
  value: string
  unit?: string
  sentence: string
  kinds: ChartKind[]
  defaultKind: ChartKind
  defaultPeriod: Period
  reduced: boolean
  palette: ReturnType<typeof seriesPalette>
  details: string
  summary?: string
  build: (period: Period, compare: CompareMode) => Bundle
  extra?: ReactNode
}) {
  const { t } = useI18n()
  const reactId = useId()
  const panelId = `${cardId}-panel`
  const labelId = `${cardId}-label`
  const sentenceId = `${cardId}-sentence`
  const [kind, setKind] = useStoredChoice(`focus-performance:${cardId}:chart`, defaultKind, kinds)
  const [period, setPeriod] = useStoredChoice(`focus-performance:${cardId}:period`, defaultPeriod, PERIODS)
  const [compare, setCompare] = useStoredChoice(`focus-performance:${cardId}:compare`, 'none', COMPARES)
  const [tableOpen, setTableOpen] = useState(false)
  const [detailsOpen, setDetailsOpen] = useState(false)
  const animate = useChartMotion(reduced)
  const safeKind = kinds.includes(kind) ? kind : defaultKind
  const bundle = build(period, compare)
  const legend = bundle.stacks
    ? [
        { label: t('performance.finished'), swatch: 'solid' },
        { label: t('performance.endedEarly'), swatch: 'hatch' },
        ...(compare === 'previous' ? [{ label: bundle.previousLabel, swatch: 'dotted' }] : []),
        ...(compare === 'goal' ? [{ label: t('performance.noGoalMetric'), swatch: 'dashed' }] : []),
      ]
    : legendFor({
    kind: safeKind,
    compare,
    actualLabel: bundle.actualLabel,
    goalLabel: bundle.goalLabel,
    previousLabel: bundle.previousLabel,
    hasGoal: bundle.points.some((point) => point.goal != null),
    hasPrevious: bundle.points.some((point) => point.previous != null) || (bundle.topics ?? []).some((topic) => topic.previous.some((value) => value != null)),
    slices: bundle.slices,
    topics: safeKind === 'donut' ? undefined : bundle.topics,
  })

  return (
    <article className="insight-card" id={cardId} data-card={cardId} aria-labelledby={labelId}>
      <h3 className="card-label" id={labelId}>
        {label}
      </h3>
      <p className="insight-value">
        {bundle.value ?? value}
        {headlineUnit(bundle, unit) ? <span className="insight-unit">{headlineUnit(bundle, unit)}</span> : null}
      </p>
      <p className="insight-sentence" id={sentenceId}>
        {bundle.sentence ?? sentence}
      </p>
      <div className="insight-controls">
        {kinds.length > 1 ? (
          <div className="tabs-type">
            <Tabs
              label={t('performance.chartTypeFor', { label })}
              tabs={kinds.map((item) => ({ id: item, label: chartLabel(item, t) }))}
              value={safeKind}
              onChange={(next) => setKind(next as ChartKind)}
              panelId={panelId}
            />
          </div>
        ) : null}
        <div className="tabs-period">
          <Tabs
            label={t('performance.periodFor', { label })}
            tabs={PERIODS.map((item) => ({ id: item, label: periodLabel(item, t) }))}
            value={period}
            onChange={(next) => setPeriod(next as Period)}
            panelId={panelId}
          />
        </div>
        <label className="compare-label">
          {t('performance.compare')}
          <select aria-label={t('performance.compareFor', { label })} value={compare} onChange={(event) => setCompare(event.target.value as CompareMode)}>
            <option value="none">{t('performance.none')}</option>
            <option value="goal">{t('performance.goalVsActual')}</option>
            <option value="previous">{previousCompareLabel(period)}</option>
          </select>
        </label>
      </div>
      <figure>
        <div role="tabpanel" id={panelId} aria-labelledby={labelId} aria-describedby={sentenceId}>
          <motion.div
            className="chart-swap"
            key={`${safeKind}-${period}-${compare}-${reactId}`}
            initial={reduced ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: reduced ? 0 : 0.15 }}
          >
            <div className="chart-frame" aria-hidden="true">
              <InsightChart
                kind={safeKind}
                compare={compare}
                points={bundle.points}
                slices={bundle.slices}
                topics={safeKind === 'donut' ? undefined : bundle.topics}
                labels={bundle.labels}
                stacks={bundle.stacks}
                unit={bundle.unit}
                palette={palette}
                animate={animate}
              />
            </div>
          </motion.div>
        </div>
        <figcaption className="sr-only">
          {bundle.stacks
            ? `${bundle.sentence ?? sentence} ${t('performance.captionStacks')}`
            : (summary ?? bundle.sentence ?? sentence)}
        </figcaption>
      </figure>
      <ul className="chart-legend">
        {legend.map((item) => (
          <li key={item.label}>
            <span className={`swatch swatch-${item.swatch}`} aria-hidden="true" />
            {item.label}
          </li>
        ))}
      </ul>
      {extra}
      <div className="card-footer">
        <button type="button" className="quiet-button" aria-expanded={tableOpen} onClick={() => setTableOpen((open) => !open)}>
          {t('performance.viewTable')}
        </button>
        <button type="button" className="quiet-button" aria-expanded={detailsOpen} onClick={() => setDetailsOpen((open) => !open)}>
          {t('performance.details')}
        </button>
      </div>
      {tableOpen ? <DataTable bundle={bundle} kind={safeKind} compare={compare} /> : null}
      {detailsOpen ? <p className="detail-copy">{details}</p> : null}
    </article>
  )
}

function DataTable({ bundle, kind, compare }: { bundle: Bundle; kind: ChartKind; compare: CompareMode }) {
  const { t } = useI18n()
  if (bundle.stacks) {
    return (
      <div className="table-scroll">
        <table className="insight-table">
          <caption className="sr-only">{t('performance.tableSessions')}</caption>
          <thead>
            <tr>
              <th>{t('performance.period')}</th>
              <th>{t('performance.finished')}</th>
              <th>{t('performance.endedEarly')}</th>
              <th>{t('performance.total')}</th>
              {compare === 'previous' ? <th>{t('performance.finishedEarlier')}</th> : null}
              {compare === 'previous' ? <th>{t('performance.endedEarlyEarlier')}</th> : null}
            </tr>
          </thead>
          <tbody>
            {bundle.stacks.map((point) => (
              <tr key={point.label}>
                <td>{point.label}</td>
                <td>{point.finished}</td>
                <td>{point.endedEarly}</td>
                <td>{point.finished + point.endedEarly}</td>
                {compare === 'previous' ? <td>{point.previousFinished ?? '—'}</td> : null}
                {compare === 'previous' ? <td>{point.previousEndedEarly ?? '—'}</td> : null}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )
  }
  if (kind === 'donut') {
    return (
      <div className="table-scroll">
        <table className="insight-table">
          <caption className="sr-only">{t('performance.chartFigures')}</caption>
          <thead>
            <tr>
              <th>{t('performance.part')}</th>
              <th>{t('performance.value')}</th>
            </tr>
          </thead>
          <tbody>
            {bundle.slices.map((slice) => (
              <tr key={slice.label}>
                <td>{slice.label}</td>
                <td>{formatTick(slice.value, bundle.unit)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )
  }
  if (bundle.topics && bundle.labels) {
    return (
      <div className="table-scroll">
        <table className="insight-table">
          <caption className="sr-only">{t('performance.chartFigures')}</caption>
          <thead>
            <tr>
              <th>{t('performance.period')}</th>
              {bundle.topics.map((topic) => (
                <th key={topic.name}>{topic.name}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {bundle.labels.map((label, index) => (
              <tr key={label}>
                <td>{label}</td>
                {bundle.topics?.map((topic) => (
                  <td key={topic.name}>{topic.values[index] == null ? '—' : formatTick(topic.values[index] ?? 0, bundle.unit)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )
  }
  return (
    <div className="table-scroll">
      <table className="insight-table">
        <caption className="sr-only">{t('performance.chartFigures')}</caption>
        <thead>
          <tr>
            <th>{t('performance.period')}</th>
            <th>{bundle.actualLabel}</th>
            {compare === 'goal' ? <th>{bundle.goalLabel}</th> : null}
            {compare === 'previous' ? <th>{bundle.previousLabel}</th> : null}
          </tr>
        </thead>
        <tbody>
          {bundle.points.map((point) => (
            <tr key={point.label}>
              <td>{point.label}</td>
              <td>{point.actual == null ? '—' : formatTick(point.actual, bundle.unit)}</td>
              {compare === 'goal' ? <td>{point.goal == null ? '—' : formatTick(point.goal, bundle.unit)}</td> : null}
              {compare === 'previous' ? <td>{point.previous == null ? '—' : formatTick(point.previous, bundle.unit)}</td> : null}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function CreditsSection({
  snapshot,
  today,
  reduced,
  palette,
}: {
  snapshot: InsightsSnapshot
  today: string
  reduced: boolean
  palette: ReturnType<typeof seriesPalette>
}) {
  const { t } = useI18n()
  const credits = creditModel(snapshot)
  const weekly = weeklyNeedModel(snapshot, today)
  return (
    <section id="credits" className="performance-section" aria-labelledby="credits-title">
      <h2 id="credits-title">{t('performance.creditsTitle')}</h2>
      <p className="section-lead">{credits.sentence}</p>
      <div className="card-grid">
        <MetricCard
          cardId="credits"
          label={t('performance.ectsEarned')}
          value={String(credits.earned)}
          unit={t('performance.ofTarget', { count: credits.target })}
          sentence={credits.sentence}
          kinds={['donut', 'bar']}
          defaultKind="donut"
          defaultPeriod="term"
          reduced={reduced}
          palette={palette}
          details={t('performance.creditsDetails')}
          build={() => ({
            points: credits.modules.map((module) => ({
              label: module.name,
              actual: module.ects,
              goal: null,
              previous: null,
            })),
            slices: credits.slices,
            unit: '',
            actualLabel: t('performance.ects'),
            goalLabel: t('performance.goal'),
            previousLabel: t('performance.earlier'),
          })}
          extra={
            <ul className="module-list">
              {credits.modules.map((module) => (
                <li key={module.id}>
                  <span>
                    {module.name} · {module.ects} {t('performance.ects')}
                  </span>
                  <span>{module.statusLabel}</span>
                </li>
              ))}
            </ul>
          }
        />
        <MetricCard
          cardId="weekly-hours"
          label={t('performance.weeklyHours')}
          value={weekly.headline}
          unit={weekly.unit}
          sentence={weekly.sentence}
          kinds={['bar', 'donut']}
          defaultKind="bar"
          defaultPeriod="week"
          reduced={reduced}
          palette={palette}
          details={t('performance.weeklyDetails')}
          build={(_period, compare) => ({
            points: weekly.rows.map((row) => ({
              label: row.name,
              actual: compare === 'none' ? row.perWeek : row.studiedThisWeek,
              goal: compare === 'goal' ? row.perWeek : null,
              previous: compare === 'previous' ? row.studiedLastWeek : null,
            })),
            slices: weekly.rows.map((row) => ({ label: row.name, value: Number.isFinite(row.perWeek) ? row.perWeek : 0 })),
            unit: 'h',
            actualLabel: compare === 'none' ? t('performance.hoursNeeded') : t('performance.studiedThisWeek'),
            goalLabel: t('performance.hoursNeeded'),
            previousLabel: t('performance.lastWeek'),
          })}
          extra={
            <ul className="need-list">
              {weekly.rows.map((row) => (
                <li key={row.name}>
                  <span>{row.sentence}</span>
                </li>
              ))}
            </ul>
          }
        />
      </div>
    </section>
  )
}

function ExamSection({
  snapshot,
  today,
  reduced,
  palette,
}: {
  snapshot: InsightsSnapshot
  today: string
  reduced: boolean
  palette: ReturnType<typeof seriesPalette>
}) {
  const { t } = useI18n()
  const exams = examModels(snapshot, today)
  const [moduleId, setModuleId] = useStoredChoice(
    'focus-performance:exam-module',
    exams[0]?.moduleId ?? '',
    exams.map((exam) => exam.moduleId),
  )
  const selected = exams.find((exam) => exam.moduleId === moduleId) ?? exams[0]
  const [period, setPeriod] = useStoredChoice('focus-performance:exams:period', 'term', PERIODS)
  const [compare, setCompare] = useStoredChoice('focus-performance:exams:compare', 'goal', COMPARES)
  const [tableOpen, setTableOpen] = useState(false)
  const [howOpen, setHowOpen] = useState(false)
  const animate = useChartMotion(reduced)
  const panelId = 'exams-panel'
  const rows = selected ? examRows(selected, period, today) : []

  return (
    <section id="exams" className="performance-section" aria-labelledby="exams-title">
      <h2 id="exams-title">{t('performance.examsTitle')}</h2>
      <p className="section-lead">{t('performance.examsLead')}</p>
      {exams.length === 0 ? <p className="section-lead">{t('performance.noExam')}</p> : null}
      <ul className="exam-list">
        {exams.map((exam) => (
          <li key={exam.moduleId} className="exam-row">
            <div className="exam-main">
              <div>
                <h3>{exam.name}</h3>
                <p>
                  {exam.dateLabel} · {exam.recommendation.daysLeft === 0 ? t('performance.today') : t('performance.daysLeft', { count: exam.recommendation.daysLeft })}
                </p>
              </div>
              <div className="exam-status">
                <VerdictChip verdict={exam.recommendation.verdict} />
                <p className="estimate-line">
                  <span className="sr-only">{t('performance.chanceReady')}</span>
                  <span className="estimate-score">{exam.recommendation.score}%</span> {t('performance.estimate')}
                </p>
              </div>
            </div>
            {exam.recommendation.verdict === 'postpone' ? (
              <p>{t('performance.postponePlan')}</p>
            ) : null}
            <ul className="need-list">
              {exam.recommendation.reasons.map((reason) => (
                <li key={reason.code}>{reason.message}</li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
      {selected ? (
        <article className="insight-card" aria-labelledby="projection-label" style={{ marginTop: '1rem' }}>
          <div className="exam-chart-head">
            <h3 className="card-label" id="projection-label">
              {t('performance.projection')}
            </h3>
            <label className="compare-label">
              {t('performance.module')}
              <select aria-label={t('performance.examChart')} value={selected.moduleId} onChange={(event) => setModuleId(event.target.value)}>
                {exams.map((exam) => (
                  <option key={exam.moduleId} value={exam.moduleId}>
                    {exam.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <p className="insight-sentence" id="projection-sentence">
            {t('performance.projectionLead')}
          </p>
          <div className="insight-controls">
            <div className="tabs-period">
              <Tabs
                label={t('performance.periodReadiness')}
                tabs={PERIODS.map((item) => ({ id: item, label: periodLabel(item, t) }))}
                value={period}
                onChange={(next) => setPeriod(next as Period)}
                panelId={panelId}
              />
            </div>
            <label className="compare-label">
              {t('performance.compare')}
              <select aria-label={t('performance.compareReadiness')} value={compare} onChange={(event) => setCompare(event.target.value as CompareMode)}>
                <option value="none">{t('performance.none')}</option>
                <option value="goal">{t('performance.goalVsActual')}</option>
                <option value="previous">{previousCompareLabel(period)}</option>
              </select>
            </label>
          </div>
          <figure>
            <div role="tabpanel" id={panelId} aria-labelledby="projection-label" aria-describedby="projection-sentence">
              <div className="chart-frame" aria-hidden="true">
                <ExamChart points={rows} examDate={selected.date} showPlan={compare === 'goal'} palette={palette} animate={animate} />
              </div>
            </div>
          </figure>
          <ul className="chart-legend">
            <li>
              <span className="swatch swatch-solid" aria-hidden="true" /> {t('performance.actual')}
            </li>
            <li>
              <span className="swatch swatch-dotted" aria-hidden="true" /> {t('performance.projectionEstimate')}
            </li>
            <li>
              <span className="swatch swatch-hatch" aria-hidden="true" /> {t('performance.uncertainty')}
            </li>
            {compare === 'goal' ? (
              <li>
                <span className="swatch swatch-dashed" aria-hidden="true" /> {t('performance.plan')}
              </li>
            ) : null}
            {compare === 'previous' ? (
              <li>
                <span className="swatch swatch-dashed" aria-hidden="true" /> {t('performance.noEarlierTerm')}
              </li>
            ) : null}
          </ul>
          <div className="card-footer">
            <button type="button" className="quiet-button" aria-expanded={tableOpen} onClick={() => setTableOpen((open) => !open)}>
              {t('performance.viewTable')}
            </button>
            <button type="button" className="quiet-button" aria-expanded={howOpen} onClick={() => setHowOpen((open) => !open)}>
              {t('performance.howCalculated')}
            </button>
          </div>
          {tableOpen ? <ExamTable rows={rows} /> : null}
          {howOpen ? <p className="detail-copy">{t('performance.explanation')}</p> : null}
        </article>
      ) : null}
    </section>
  )
}

function examRows(exam: ExamModel, period: Period, today: string): ExamPoint[] {
  return readinessRows(exam.projection, exam.recommendation.requiredHours, period, today).map((row) => ({
    date: row.date,
    label: row.label,
    actual: row.actual,
    projected: row.projected,
    bandLow: row.bandLow,
    bandHigh: row.bandHigh,
    required: row.required,
    hoursActual: row.hoursActual,
    hoursProjected: row.hoursProjected,
    hoursBandLow: row.hoursBandLow,
    hoursBandHigh: row.hoursBandHigh,
    hoursRequired: row.hoursRequired,
  }))
}

function hoursCell(value: number | null) {
  return value == null ? '—' : formatTick(value, 'h')
}

function percentCell(value: number | null) {
  return value == null ? '—' : `${Math.round(value)}%`
}

function ExamTable({ rows }: { rows: ExamPoint[] }) {
  const { t } = useI18n()
  return (
    <div className="table-scroll">
      <table className="insight-table">
        <caption className="sr-only">{t('performance.examTableCaption')}</caption>
        <thead>
          <tr>
            <th>{t('performance.date')}</th>
            <th>{t('performance.actualHours')}</th>
            <th>{t('performance.actualPercent')}</th>
            <th>{t('performance.projectedHours')}</th>
            <th>{t('performance.projectedPercent')}</th>
            <th>{t('performance.lowHours')}</th>
            <th>{t('performance.lowPercent')}</th>
            <th>{t('performance.highHours')}</th>
            <th>{t('performance.highPercent')}</th>
            <th>{t('performance.planHours')}</th>
            <th>{t('performance.planPercent')}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.date}>
              <td>{row.label}</td>
              <td>{hoursCell(row.hoursActual)}</td>
              <td>{percentCell(row.actual)}</td>
              <td>{hoursCell(row.hoursProjected)}</td>
              <td>{percentCell(row.projected)}</td>
              <td>{hoursCell(row.hoursBandLow)}</td>
              <td>{percentCell(row.bandLow)}</td>
              <td>{hoursCell(row.hoursBandHigh)}</td>
              <td>{percentCell(row.bandHigh)}</td>
              <td>{hoursCell(row.hoursRequired)}</td>
              <td>{percentCell(row.required)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function VerdictChip({ verdict }: { verdict: Verdict }) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const tipId = useId()
  const text =
    verdict === 'postpone'
      ? t('performance.postponePlan')
      : verdict === 'possible'
        ? t('performance.possibleTip')
        : t('performance.likelyTip')
  return (
    <span className="tip" onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}>
      <button
        type="button"
        className={`verdict verdict-${verdict}`}
        aria-describedby={open ? tipId : undefined}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') setOpen(false)
        }}
      >
        {verdict === 'likely' ? null : <span className={`chip-swatch chip-swatch-${verdict}`} aria-hidden="true" />}
        <VerdictIcon verdict={verdict} />
        {VERDICT_LABEL[verdict]}
      </button>
      {open ? (
        <span role="tooltip" id={tipId} className="tip-bubble">
          {text}
        </span>
      ) : null}
    </span>
  )
}

function VerdictIcon({ verdict }: { verdict: Verdict }) {
  if (verdict === 'likely') {
    return (
      <svg viewBox="0 0 16 16" aria-hidden="true">
        <path d="M3 8.2 6.3 11.5 13 4.5" fill="none" stroke="currentColor" strokeWidth="2" />
      </svg>
    )
  }
  if (verdict === 'possible') return <span aria-hidden="true">~</span>
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <rect x="3" y="3" width="3.2" height="10" fill="currentColor" />
      <rect x="9.8" y="3" width="3.2" height="10" fill="currentColor" />
    </svg>
  )
}

function HealthSection({
  snapshot,
  today,
  reduced,
  palette,
}: {
  snapshot: InsightsSnapshot
  today: string
  reduced: boolean
  palette: ReturnType<typeof seriesPalette>
}) {
  const health = healthModel(snapshot)
  const switches = useHealthSwitches()
  const categories = [
    { id: 'sleep' as const, label: 'Sleep', value: health.sleepValue, unit: 'h', sentence: health.sleepSentence, field: 'sleepMinutes' as const, hours: true },
    { id: 'activity' as const, label: 'Activity', value: health.stepsValue, unit: 'steps', sentence: health.stepsSentence, field: 'steps' as const, hours: false },
    { id: 'calories' as const, label: 'Calories', value: health.caloriesValue, unit: '', sentence: health.caloriesSentence, field: 'calories' as const, hours: false },
    { id: 'water' as const, label: 'Water', value: health.waterValue, unit: 'ml', sentence: health.waterSentence, field: 'waterMl' as const, hours: false },
  ]
  const [moodOn, setMoodOn] = switches.mood
  const anyOn = moodOn || categories.some((category) => switches[category.id][0])

  return (
    <section id="health" className="performance-section" aria-labelledby="health-title">
      <h2 id="health-title">Optional: health</h2>
      <p className="section-lead">Only if it helps you. Nothing here is required.</p>
      {categories.map((category) => {
        const [on, setOn] = switches[category.id]
        return (
          <button
            key={category.id}
            type="button"
            className={on ? 'health-switch is-on' : 'health-switch is-off'}
            role="switch"
            aria-checked={on}
            onClick={() => setOn(!on)}
          >
            <span className="health-track" aria-hidden="true">
              <span className="health-knob" />
            </span>
            <span className="health-name">{category.label}</span>
            <span className="health-state">{on ? 'On' : 'Off'}</span>
          </button>
        )
      })}
      <button
        type="button"
        className={moodOn ? 'health-switch is-on' : 'health-switch is-off'}
        role="switch"
        aria-checked={moodOn}
        onClick={() => setMoodOn(!moodOn)}
      >
        <span className="health-track" aria-hidden="true">
          <span className="health-knob" />
        </span>
        <span className="health-name">Mood</span>
        <span className="health-state">{moodOn ? 'On' : 'Off'}</span>
      </button>
      {anyOn ? null : <p className="section-lead">Turn one on to see sample data.</p>}
      <div className="health-grid">
        {categories.map((category) =>
          switches[category.id][0] ? (
            <MetricCard
              key={category.id}
              cardId={`health-${category.id}`}
              label={category.label}
              value={category.value}
              unit={category.unit || undefined}
              sentence={category.sentence}
              kinds={['bar', 'line']}
              defaultKind="bar"
              defaultPeriod="term"
              reduced={reduced}
              palette={palette}
              details="This is sample health data. It is not a target and it does not change the exam estimate."
              build={(period) => {
                const points = healthSeries(snapshot, today, period, category.field, category.hours)
                const values = points.map((point) => point.actual).filter((item): item is number => item != null)
                const average = values.length === 0 ? null : values.reduce((sum, item) => sum + item, 0) / values.length
                const sentence =
                  category.field === 'sleepMinutes'
                    ? sleepSentence(average)
                    : category.field === 'steps'
                      ? stepsSentence(average)
                      : category.field === 'calories'
                        ? caloriesSentence(average)
                        : waterSentence(average)
                const shown =
                  average == null ? '—' : category.hours ? formatHours(average) : String(Math.round(average))
                return {
                  points: toPoints(points),
                  slices: [],
                  value: category.hours ? (average == null ? '—' : formatHours(average).replace(/ h$/, '')) : shown,
                  unit: category.hours ? 'h' : category.unit,
                  sentence,
                  actualLabel: category.label,
                  goalLabel: 'No target is set',
                  previousLabel: previousCompareLabel(period),
                }
              }}
            />
          ) : null,
        )}
        {moodOn ? (
          <article className="health-card">
            <h3 className="card-label">Mood</h3>
            <div className="mood-row">
              {health.mood ? <MoodFace mood={health.mood} /> : null}
              <p className="insight-value">{health.moodLabel}</p>
            </div>
            <p className="insight-sentence">{health.moodSentence}</p>
            <ul className="mood-list">
              {(snapshot.health ?? [])
                .filter((day) => day.mood)
                .map((day) => (
                  <li key={day.date}>
                    <span className="mood-row">
                      <MoodFace mood={day.mood ?? 'okay'} />
                      {MOOD_LABEL[day.mood ?? 'okay']}
                    </span>
                    <span>{day.date}</span>
                  </li>
                ))}
            </ul>
          </article>
        ) : null}
      </div>
    </section>
  )
}

function useHealthSwitches() {
  const sleep = useStoredFlag('focus-performance:health:sleep')
  const activity = useStoredFlag('focus-performance:health:activity')
  const calories = useStoredFlag('focus-performance:health:calories')
  const water = useStoredFlag('focus-performance:health:water')
  const mood = useStoredFlag('focus-performance:health:mood')
  return { sleep, activity, calories, water, mood }
}

function MoodFace({ mood }: { mood: 'low' | 'okay' | 'good' }) {
  const mouth = mood === 'good' ? 'M6 16 Q12 21 18 16' : mood === 'low' ? 'M6 20 Q12 15 18 20' : 'M6 18 H18'
  return (
    <svg className="mood-face" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <circle cx="8.5" cy="10" r="1" fill="currentColor" />
      <circle cx="15.5" cy="10" r="1" fill="currentColor" />
      <path d={mouth} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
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

function useChartMotion(reduced: boolean) {
  const [animate, setAnimate] = useState(!reduced)
  useEffect(() => {
    if (reduced) {
      setAnimate(false)
      return
    }
    const timer = window.setTimeout(() => setAnimate(false), 400)
    return () => window.clearTimeout(timer)
  }, [reduced])
  return animate && !reduced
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

function chartLabel(kind: ChartKind, t: (key: string) => string) {
  if (kind === 'donut') return t('performance.donut')
  if (kind === 'bar') return t('performance.bar')
  return t('performance.line')
}

function periodLabel(period: Period, t: (key: string) => string) {
  if (period === 'day') return t('performance.day')
  if (period === 'week') return t('performance.week')
  return t('performance.term')
}
