import { healthModel, healthSeries } from '../domain/present'
import type { InsightsSnapshot } from '../domain/types'
import {
  caloriesSentence,
  formatHours,
  MOOD_LABEL,
  previousCompareLabel,
  sleepSentence,
  stepsSentence,
  waterSentence,
} from '../domain/wording'
import MetricCard from './MetricCard'
import { seriesPalette } from './palette'
import { toPoints } from './performanceBundles'
import { useStoredFlag } from './useStored'

/**
 * Optional health & fitness insights section. Currently dormant on PerformancePage
 * until health tracking returns as its own dedicated feature.
 */
export default function HealthSection({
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
