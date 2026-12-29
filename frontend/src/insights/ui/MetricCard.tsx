import { useEffect, useId, useState, type ReactNode } from 'react'
import { motion } from 'framer-motion'

import { useI18n } from '../../i18n'
import { previousCompareLabel, type Period } from '../domain/wording'
import InsightChart, {
  formatTick,
  legendFor,
  type ChartKind,
  type CompareMode,
} from './InsightChart'
import { seriesPalette } from './palette'
import {
  COMPARES,
  PERIODS,
  chartLabel,
  headlineUnit,
  periodLabel,
  type MetricBundle,
} from './performanceBundles'
import Tabs from './Tabs'
import { useStoredChoice } from './useStored'

export function useChartMotion(reduced: boolean): boolean {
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

export default function MetricCard({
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
  build: (period: Period, compare: CompareMode) => MetricBundle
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
        hasPrevious:
          bundle.points.some((point) => point.previous != null) ||
          (bundle.topics ?? []).some((topic) => topic.previous.some((entry) => entry != null)),
        slices: bundle.slices,
        topics: safeKind === 'donut' ? undefined : bundle.topics,
      })

  const resolvedUnit = headlineUnit(bundle, unit)

  return (
    <article className="insight-card" id={cardId} data-card={cardId} aria-labelledby={labelId}>
      <h3 className="card-label" id={labelId}>
        {label}
      </h3>
      <p className="insight-value">
        {bundle.value ?? value}
        {resolvedUnit ? <span className="insight-unit">{resolvedUnit}</span> : null}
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
          <select
            aria-label={t('performance.compareFor', { label })}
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
          aria-expanded={detailsOpen}
          onClick={() => setDetailsOpen((open) => !open)}
        >
          {t('performance.details')}
        </button>
      </div>
      {tableOpen ? <DataTable bundle={bundle} kind={safeKind} compare={compare} /> : null}
      {detailsOpen ? <p className="detail-copy">{details}</p> : null}
    </article>
  )
}

function DataTable({
  bundle,
  kind,
  compare,
}: {
  bundle: MetricBundle
  kind: ChartKind
  compare: CompareMode
}) {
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
                  <td key={topic.name}>
                    {topic.values[index] == null ? '—' : formatTick(topic.values[index] ?? 0, bundle.unit)}
                  </td>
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
              {compare === 'previous' ? (
                <td>{point.previous == null ? '—' : formatTick(point.previous, bundle.unit)}</td>
              ) : null}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
