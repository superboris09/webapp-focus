import { useId } from 'react'
import { useI18n } from '../i18n'
import { CHART_Y_MAX, CHART_Y_TICKS, weekdayLabel, weekHasStudy, type WeekPoint } from './notesModel'

const MONO = 'ui-monospace, "IBM Plex Mono", "Roboto Mono", monospace'
const YELLOW = '#e2b714'
const GREY = '#646669'
const CARD = '#2c2e31'
const PLOT = '#323437'

type SecondarySeries = {
  label: string
  points: readonly WeekPoint[]
}

type Props = {
  points: readonly WeekPoint[]
  /** Optional grey series. Off unless a caller passes a label and values. */
  secondary?: SecondarySeries
  primaryLabel?: string
  emptyLabel?: string
  reducedMotion?: boolean
}

const WIDTH = 720
const HEIGHT = 248
const PAD = { l: 58, r: 22, t: 26, b: 34 }

export default function WeeklyStudyChart({
  points,
  secondary,
  primaryLabel,
  emptyLabel,
  reducedMotion = false,
}: Props) {
  const { t } = useI18n()
  const resolvedPrimary = primaryLabel ?? t('notes.study')
  const resolvedEmpty = emptyLabel ?? t('notes.noStudy')
  const titleId = useId()
  const descId = useId()
  const plotW = WIDTH - PAD.l - PAD.r
  const plotH = HEIGHT - PAD.t - PAD.b
  const xAt = (index: number) => PAD.l + (points.length <= 1 ? plotW / 2 : (index / (points.length - 1)) * plotW)
  const yAt = (hours: number) => PAD.t + (1 - Math.min(CHART_Y_MAX, Math.max(0, hours)) / CHART_Y_MAX) * plotH
  const primary = toDots(points, xAt, yAt)
  const extra = secondary ? toDots(alignSecondary(points, secondary.points), xAt, yAt) : []
  const empty = !weekHasStudy(points) && !weekHasStudy(secondary?.points ?? [])
  const description = describeWeek(points, secondary, t)

  return (
    <section className="study-card" aria-labelledby={titleId}>
      <div className="study-card-head">
        <h2 id={titleId}>{t('notes.thisWeek')}</h2>
        {secondary ? (
          <ul className="study-legend">
            <li>
              <span className="study-swatch study-swatch-primary" aria-hidden="true" />
              {resolvedPrimary}
            </li>
            <li>
              <span className="study-swatch study-swatch-secondary" aria-hidden="true" />
              {secondary.label}
            </li>
          </ul>
        ) : null}
      </div>
      <svg
        className="study-chart"
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        role="img"
        aria-labelledby={`${titleId} ${descId}`}
      >
        <desc id={descId}>{description}</desc>
        <rect x={PAD.l} y={PAD.t} width={plotW} height={plotH} fill={PLOT} />
        {CHART_Y_TICKS.map((tick) => {
          const y = yAt(tick)
          return (
            <g key={tick}>
              <line x1={PAD.l} y1={y} x2={PAD.l + plotW} y2={y} stroke={GREY} strokeOpacity={0.35} />
              <text x={PAD.l - 10} y={y + 4} textAnchor="end" fill={GREY} fontSize="11" fontFamily={MONO}>
                {tick}
              </text>
            </g>
          )
        })}
        {primary.map((dot, index) => (
          <line
            key={dot.weekday}
            x1={dot.x}
            y1={PAD.t}
            x2={dot.x}
            y2={PAD.t + plotH}
            stroke={GREY}
            strokeOpacity={index === 0 ? 0 : 0.22}
          />
        ))}
        <text
          x={16}
          y={PAD.t + plotH / 2}
          fill={GREY}
          fontSize="11"
          fontFamily={MONO}
          textAnchor="middle"
          transform={`rotate(-90 16 ${PAD.t + plotH / 2})`}
        >
          {t('notes.hours')}
        </text>
        {primary.map((dot) => (
          <text key={`${dot.weekday}-label`} x={dot.x} y={HEIGHT - 10} textAnchor="middle" fill={GREY} fontSize="11" fontFamily={MONO}>
            {weekdayLabel(dot.weekday as WeekPoint['weekday'])}
          </text>
        ))}
        {!empty && extra.length > 1 ? (
          <path
            d={smoothPath(extra)}
            fill="none"
            stroke={GREY}
            strokeWidth="2"
            strokeDasharray="6 5"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        ) : null}
        {!empty && extra.map((dot) => (
          <circle key={`${dot.weekday}-grey`} cx={dot.x} cy={dot.y} r="3.2" fill={GREY} />
        ))}
        {!empty && primary.length > 1 ? (
          <path
            d={smoothPath(primary)}
            fill="none"
            stroke={YELLOW}
            strokeWidth="2.5"
            strokeLinejoin="round"
            strokeLinecap="round"
            pathLength={1}
            className={reducedMotion ? 'study-line' : 'study-line study-line-draw'}
          />
        ) : null}
        {!empty &&
          primary.map((dot) => (
            <g key={`${dot.weekday}-dot`}>
              <circle cx={dot.x} cy={dot.y} r="4.2" fill={YELLOW} stroke={CARD} strokeWidth="1.5" />
              {dot.clipped ? (
                <text x={dot.x} y={dot.y - 10} textAnchor="middle" fill={YELLOW} fontSize="10" fontFamily={MONO}>
                  10+
                </text>
              ) : null}
            </g>
          ))}
      </svg>
      {empty ? <p className="study-caption">{resolvedEmpty}</p> : null}
    </section>
  )
}

type Dot = { x: number; y: number; weekday: string; clipped: boolean }

function toDots(
  points: readonly WeekPoint[],
  xAt: (index: number) => number,
  yAt: (hours: number) => number,
): Dot[] {
  return points.map((point, index) => ({
    x: xAt(index),
    y: yAt(point.plotHours),
    weekday: point.weekday,
    clipped: point.clipped,
  }))
}

function alignSecondary(primary: readonly WeekPoint[], secondary: readonly WeekPoint[]): WeekPoint[] {
  return primary.map((point, index) => {
    const found = secondary.find((item) => item.weekday === point.weekday) ?? secondary[index]
    if (found) return found
    return { ...point, hours: 0, plotHours: 0, clipped: false }
  })
}

function smoothPath(dots: readonly Dot[]): string {
  if (dots.length === 0) return ''
  const first = dots[0]
  if (!first) return ''
  if (dots.length === 1) return `M ${first.x} ${first.y}`
  const top = Math.min(...dots.map((dot) => dot.y))
  const bottom = Math.max(...dots.map((dot) => dot.y))
  let path = `M ${round(first.x)} ${round(first.y)}`
  for (let index = 0; index < dots.length - 1; index += 1) {
    const p0 = dots[index - 1] ?? dots[index]
    const p1 = dots[index]
    const p2 = dots[index + 1]
    const p3 = dots[index + 2] ?? p2
    if (!p0 || !p1 || !p2 || !p3) continue
    const c1x = p1.x + (p2.x - p0.x) / 6
    const c1y = clamp(p1.y + (p2.y - p0.y) / 6, top, bottom)
    const c2x = p2.x - (p3.x - p1.x) / 6
    const c2y = clamp(p2.y - (p3.y - p1.y) / 6, top, bottom)
    path += ` C ${round(c1x)} ${round(c1y)}, ${round(c2x)} ${round(c2y)}, ${round(p2.x)} ${round(p2.y)}`
  }
  return path
}

function describeWeek(
  points: readonly WeekPoint[],
  secondary: SecondarySeries | undefined,
  t: (key: string, params?: Record<string, string | number>) => string,
): string {
  const days = points
    .map((point) => {
      const hours = point.clipped ? t('notes.moreThan10Hours') : t('notes.hoursCount', { count: Number(trimHours(point.hours)) })
      return `${weekdayLabel(point.weekday)} ${hours}`
    })
    .join(', ')
  if (!secondary) return t('notes.studyTimeDays', { days })
  return t('notes.greySeries', { days, label: secondary.label })
}

function trimHours(hours: number): string {
  if (Number.isInteger(hours)) return String(hours)
  return hours.toFixed(2).replace(/0+$/, '').replace(/\.$/, '')
}

function round(value: number): string {
  return value.toFixed(2)
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}
