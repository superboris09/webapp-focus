import { useId, useState } from 'react'

import { useI18n } from '../../i18n'
import { VERDICT_LABEL } from '../domain/examRecommendation'
import { examModels, readinessRows, type ExamModel } from '../domain/present'
import type { InsightsSnapshot, Verdict } from '../domain/types'
import { previousCompareLabel, type Period } from '../domain/wording'
import { ExamChart, formatTick, type CompareMode, type ExamPoint } from './InsightChart'
import { useChartMotion } from './MetricCard'
import { seriesPalette } from './palette'
import { COMPARES, PERIODS, periodLabel } from './performanceBundles'
import Tabs from './Tabs'
import { useStoredChoice } from './useStored'

export default function ExamSection({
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
                  {exam.dateLabel} ·{' '}
                  {exam.recommendation.daysLeft === 0
                    ? t('performance.today')
                    : t('performance.daysLeft', { count: exam.recommendation.daysLeft })}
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
            {exam.recommendation.verdict === 'postpone' ? <p>{t('performance.postponePlan')}</p> : null}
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
              <select
                aria-label={t('performance.examChart')}
                value={selected.moduleId}
                onChange={(event) => setModuleId(event.target.value)}
              >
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
              <select
                aria-label={t('performance.compareReadiness')}
                value={compare}
                onChange={(event) => setCompare(event.target.value as CompareMode)}
              >
                <option value="none">{t('performance.none')}</option>
                <option value="goal">{t('performance.goalVsActual')}</option>
                <option value="previous">{previousCompareLabel(period)}</option>
              </select>
            </label>
          </div>
          <figure>
            <div role="tabpanel" id={panelId} aria-labelledby="projection-label" aria-describedby="projection-sentence">
              <div className="chart-frame" aria-hidden="true">
                <ExamChart
                  points={rows}
                  examDate={selected.date}
                  showPlan={compare === 'goal'}
                  palette={palette}
                  animate={animate}
                />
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
            <button
              type="button"
              className="quiet-button"
              aria-expanded={tableOpen}
              onClick={() => setTableOpen((open) => !open)}
            >
              {t('performance.viewTable')}
            </button>
            <button
              type="button"
              className="quiet-button"
              aria-expanded={howOpen}
              onClick={() => setHowOpen((open) => !open)}
            >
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

function hoursCell(value: number | null): string {
  return value == null ? '—' : formatTick(value, 'h')
}

function percentCell(value: number | null): string {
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
