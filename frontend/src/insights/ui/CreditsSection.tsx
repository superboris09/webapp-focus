import { useI18n } from '../../i18n'
import { creditModel, weeklyNeedModel } from '../domain/present'
import type { InsightsSnapshot } from '../domain/types'
import MetricCard from './MetricCard'
import { seriesPalette } from './palette'

export default function CreditsSection({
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
            slices: weekly.rows.map((row) => ({
              label: row.name,
              value: Number.isFinite(row.perWeek) ? row.perWeek : 0,
            })),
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
