import { useId } from 'react'
import { formatNumber } from '../../i18n/format'
import { getLanguage } from '../../i18n/language'
import { t } from '../../i18n/translate'
import { useI18n } from '../../i18n'
import {
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  Customized,
  LabelList,
  Line,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  XAxis,
  YAxis,
} from 'recharts'
import type { SeriesPalette, Tone } from './palette'
import { toneColor } from './palette'

export type ChartKind = 'donut' | 'bar' | 'line'
export type CompareMode = 'none' | 'goal' | 'previous'

export interface ChartPoint {
  label: string
  actual: number | null
  goal: number | null
  previous: number | null
  inProgress?: boolean
}

export interface ChartSlice {
  label: string
  value: number
}

export interface ChartTopic {
  name: string
  tone: Tone
  values: Array<number | null>
  previous: Array<number | null>
}

export interface StackPoint {
  label: string
  finished: number
  endedEarly: number
  previousFinished: number | null
  previousEndedEarly: number | null
  inProgress?: boolean
}

export interface ExamPoint {
  date: string
  label: string
  actual: number | null
  projected: number | null
  bandLow: number | null
  bandHigh: number | null
  required: number | null
  hoursActual: number | null
  hoursProjected: number | null
  hoursBandLow: number | null
  hoursBandHigh: number | null
  hoursRequired: number | null
}

const PATTERN = ['solid', 'dots', 'cross', 'lines'] as const

export function formatTick(value: number, unit: string) {
  if (!Number.isFinite(value)) return ''
  if (unit === '%') return `${Math.round(value)}%`
  if (unit === 'h') {
    const rounded = Math.round(value * 10) / 10
    const text =
      getLanguage() === 'en'
        ? Number.isInteger(rounded)
          ? String(rounded)
          : rounded.toFixed(1)
        : formatNumber(rounded, { maximumFractionDigits: 1, minimumFractionDigits: Number.isInteger(rounded) ? 0 : 1 })
    return `${text} ${t('performance.hourUnit')}`
  }
  return `${Math.round(value)}`
}

function Patterns({ prefix, palette }: { prefix: string; palette: SeriesPalette }) {
  return (
    <defs>
      <pattern id={`${prefix}-solid`} width="8" height="8" patternUnits="userSpaceOnUse">
        <rect width="8" height="8" fill={palette.actual} />
      </pattern>
      <pattern id={`${prefix}-hatch`} width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <rect width="8" height="8" fill={palette.last} opacity="0.45" />
        <line x1="0" y1="0" x2="0" y2="8" stroke={palette.actual} strokeWidth="2" />
      </pattern>
      <pattern id={`${prefix}-dots`} width="8" height="8" patternUnits="userSpaceOnUse">
        <rect width="8" height="8" fill={palette.ochre} opacity="0.2" />
        <circle cx="2" cy="2" r="1.4" fill={palette.ochre} />
        <circle cx="6" cy="6" r="1.4" fill={palette.ochre} />
      </pattern>
      <pattern id={`${prefix}-cross`} width="8" height="8" patternUnits="userSpaceOnUse">
        <path d="M0 0 L8 8 M8 0 L0 8" stroke={palette.slate} strokeWidth="1.3" />
      </pattern>
      <pattern id={`${prefix}-lines`} width="8" height="8" patternUnits="userSpaceOnUse">
        <path d="M2 0 V8 M6 0 V8" stroke={palette.ink} strokeWidth="1.5" />
      </pattern>
    </defs>
  )
}

function inkOf(palette: SeriesPalette) {
  return palette.goal === '#221c16' ? '#221c16' : '#f6f0e6'
}

export default function InsightChart({
  kind,
  compare,
  points,
  slices,
  topics,
  labels,
  stacks,
  unit,
  palette,
  animate,
  estimate = false,
}: {
  kind: ChartKind
  compare: CompareMode
  points: ChartPoint[]
  slices: ChartSlice[]
  topics?: ChartTopic[]
  labels?: string[]
  stacks?: StackPoint[]
  unit: string
  palette: SeriesPalette
  animate: boolean
  estimate?: boolean
}) {
  const { t: translate } = useI18n()
  const prefix = useId().replace(/:/g, '')
  const ink = inkOf(palette)
  const showGoal = compare === 'goal' && points.some((point) => point.goal != null)
  const showPrevious = compare === 'previous' && points.some((point) => point.previous != null)
  const lastActual = points.reduce((found, point, index) => (point.actual != null ? index : found), -1)
  const last = points[lastActual]

  if (kind === 'donut') {
    const data = slices.filter((slice) => slice.value > 0)
    const empty = data.length === 0
    const pieData = empty ? [{ label: translate('performance.none'), value: 1 }] : data
    return (
      <ResponsiveContainer width="100%" height="100%">
        <PieChart margin={{ top: 12, right: 36, left: 36, bottom: 12 }}>
          <Customized component={() => <Patterns prefix={prefix} palette={palette} />} />
          <Pie
            data={pieData}
            dataKey="value"
            nameKey="label"
            innerRadius="56%"
            outerRadius="76%"
            paddingAngle={empty ? 0 : 2}
            isAnimationActive={animate && !empty}
            animationDuration={300}
            animationEasing="ease-out"
            stroke={palette.paper}
            label={false}
          >
            {pieData.map((slice, index) => (
              <Cell
                key={slice.label}
                fill={empty ? palette.band : `url(#${prefix}-${PATTERN[index % 4]})`}
              />
            ))}
          </Pie>
        </PieChart>
      </ResponsiveContainer>
    )
  }

  if (stacks && stacks.length > 0) {
    const rows = stacks.map((point) => ({
      label: point.label,
      finished: point.finished,
      endedEarly: point.endedEarly,
      previous:
        point.previousFinished == null || point.previousEndedEarly == null
          ? null
          : point.previousFinished + point.previousEndedEarly,
    }))
    return (
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={rows} margin={{ top: 16, right: 72, left: 0, bottom: 0 }}>
          <Customized component={() => <Patterns prefix={prefix} palette={palette} />} />
          <CartesianGrid stroke={ink} strokeOpacity={0.12} vertical={false} />
          <XAxis dataKey="label" tick={{ fill: ink, fontSize: 12 }} axisLine={{ stroke: ink }} tickLine={false} interval="preserveStartEnd" />
          <YAxis tick={{ fill: ink, fontSize: 12 }} axisLine={false} tickLine={false} width={36} allowDecimals={false} />
          {kind === 'bar' ? (
            <Bar dataKey="finished" stackId="sessions" fill={`url(#${prefix}-solid)`} maxBarSize={36} isAnimationActive={animate} animationDuration={300} />
          ) : (
            <Line type="monotone" dataKey="finished" stroke={palette.actual} strokeWidth={2} dot={{ r: 3, fill: palette.actual }} isAnimationActive={animate} animationDuration={300} />
          )}
          {kind === 'bar' ? (
            <Bar dataKey="endedEarly" stackId="sessions" fill={`url(#${prefix}-hatch)`} maxBarSize={36} isAnimationActive={animate} animationDuration={300}>
              <LabelList
                content={(props: { x?: number | string; y?: number | string; width?: number | string; index?: number }) => {
                  const point = stacks[props.index ?? -1]
                  if (!point?.inProgress || props.x == null || props.y == null) return <g />
                  const barRight = Number(props.x) + Number(props.width ?? 0)
                  return (
                    <text x={barRight + 6} y={Number(props.y) + 4} textAnchor="start" fill={ink} fontSize={12} fontFamily="Source Sans 3, sans-serif">
                      {translate('performance.soFarCount', { count: point.finished + point.endedEarly })}
                    </text>
                  )
                }}
              />
            </Bar>
          ) : (
            <Line type="monotone" dataKey="endedEarly" stroke={palette.actual} strokeWidth={2} strokeDasharray="2 3" dot={false} isAnimationActive={animate} animationDuration={300} />
          )}
          {compare === 'previous' ? (
            <Line type="monotone" dataKey="previous" stroke={palette.actual} strokeWidth={2} strokeDasharray="6 4" strokeOpacity={0.7} dot={false} isAnimationActive={animate} connectNulls={false} />
          ) : null}
        </ComposedChart>
      </ResponsiveContainer>
    )
  }

  if (topics && labels && topics.length > 0) {
    const rows = labels.map((label, index) => {
      const row: Record<string, string | number | null> = { label }
      topics.forEach((topic, topicIndex) => {
        row[`t${topicIndex}`] = topic.values[index] ?? null
        row[`p${topicIndex}`] = topic.previous[index] ?? null
      })
      return row
    })
    return (
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={rows} margin={{ top: 24, right: 8, left: 0, bottom: 0 }}>
          <Customized component={() => <Patterns prefix={prefix} palette={palette} />} />
          <CartesianGrid stroke={ink} strokeOpacity={0.12} vertical={false} />
          <XAxis dataKey="label" tick={{ fill: ink, fontSize: 12 }} axisLine={{ stroke: ink }} tickLine={false} />
          <YAxis tick={{ fill: ink, fontSize: 12 }} axisLine={false} tickLine={false} width={36} />
          {topics.map((topic, index) =>
            kind === 'bar' ? (
              <Bar
                key={topic.name}
                dataKey={`t${index}`}
                fill={`url(#${prefix}-${PATTERN[index % 4]})`}
                isAnimationActive={animate}
                animationDuration={300}
                maxBarSize={26}
              />
            ) : (
              <Line
                key={topic.name}
                type="monotone"
                dataKey={`t${index}`}
                stroke={toneColor(palette, topic.tone)}
                strokeWidth={2}
                strokeDasharray={index === 0 ? undefined : ['2 3', '6 4', '1 4'][(index - 1) % 3]}
                dot={{ r: 3, fill: toneColor(palette, topic.tone) }}
                isAnimationActive={animate}
                animationDuration={300}
                connectNulls
              />
            ),
          )}
          {compare === 'previous'
            ? topics.map((topic, index) => (
                <Line
                  key={`${topic.name}-prev`}
                  type="monotone"
                  dataKey={`p${index}`}
                  stroke={toneColor(palette, topic.tone)}
                  strokeWidth={2}
                  strokeDasharray="2 3"
                  strokeOpacity={0.75}
                  dot={false}
                  isAnimationActive={animate}
                  connectNulls={false}
                />
              ))
            : null}
        </ComposedChart>
      </ResponsiveContainer>
    )
  }

  return (
    <ResponsiveContainer width="100%" height="100%">
      <ComposedChart data={points} margin={{ top: 16, right: 84, left: 0, bottom: 0 }}>
        <Customized component={() => <Patterns prefix={prefix} palette={palette} />} />
        <CartesianGrid stroke={ink} strokeOpacity={0.12} vertical={false} />
        <XAxis dataKey="label" tick={{ fill: ink, fontSize: 12 }} axisLine={{ stroke: ink }} tickLine={false} interval="preserveStartEnd" />
        <YAxis tick={{ fill: ink, fontSize: 12 }} axisLine={false} tickLine={false} width={44} tickFormatter={(value: number) => formatTick(Number(value), unit)} />
        {kind === 'bar' ? (
          <Bar dataKey="actual" maxBarSize={36} isAnimationActive={animate} animationDuration={300} animationEasing="ease-out">
            {points.map((point) => (
              <Cell key={point.label} fill={point.inProgress ? `url(#${prefix}-hatch)` : `url(#${prefix}-solid)`} />
            ))}
            <LabelList
              content={(props: { x?: number | string; y?: number | string; width?: number | string; value?: number | string; index?: number }) => {
                const point = points[props.index ?? -1]
                if (!point?.inProgress || props.x == null || props.y == null || props.value == null) return null
                const barRight = Number(props.x) + Number(props.width ?? 0)
                const mid = Number(props.y) + 8
                return (
                  <text x={barRight + 6} y={mid} textAnchor="start" fill={ink} fontSize={12} fontFamily="Source Sans 3, sans-serif">
                    {formatTick(Number(props.value), unit)}
                    {estimate ? ` ${translate('performance.est')}` : ''} {translate('performance.soFar')}
                  </text>
                )
              }}
            />
          </Bar>
        ) : (
          <Line
            type="monotone"
            dataKey="actual"
            stroke={palette.actual}
            strokeWidth={2}
            dot={{ r: 3, fill: palette.actual }}
            isAnimationActive={animate}
            animationDuration={300}
            animationEasing="ease-out"
            connectNulls={false}
          />
        )}
        {showPrevious && kind === 'bar' ? (
          <Bar dataKey="previous" fill={`url(#${prefix}-hatch)`} maxBarSize={36} isAnimationActive={animate} animationDuration={300} />
        ) : null}
        {showPrevious && kind === 'line' ? (
          <Line type="monotone" dataKey="previous" stroke={palette.last} strokeWidth={2} strokeDasharray="2 3" dot={false} isAnimationActive={animate} connectNulls={false} />
        ) : null}
        {showGoal ? (
          <Line type="monotone" dataKey="goal" stroke={palette.goal} strokeWidth={2} strokeDasharray="6 4" dot={false} isAnimationActive={animate} connectNulls />
        ) : null}
        {kind === 'line' && last?.inProgress && last.actual != null ? (
          <ReferenceLine
            x={last.label}
            stroke="transparent"
            label={{ value: `${formatTick(last.actual, unit)} ${translate('performance.soFar')}`, position: 'top', fill: ink, fontSize: 12 }}
          />
        ) : null}
      </ComposedChart>
    </ResponsiveContainer>
  )
}

function BandShape(props: {
  xAxisMap?: Record<string, { scale: (value: string) => number }>
  yAxisMap?: Record<string, { scale: (value: number) => number }>
  data?: ExamPoint[]
  fill?: string
}) {
  const xAxis = props.xAxisMap ? Object.values(props.xAxisMap)[0] : undefined
  const yAxis = props.yAxisMap ? Object.values(props.yAxisMap)[0] : undefined
  const rows = (props.data ?? []).filter((row) => row.bandLow != null && row.bandHigh != null)
  if (!xAxis || !yAxis || rows.length < 2) return null
  const top = rows.map((row) => `${xAxis.scale(row.date)},${yAxis.scale(row.bandHigh ?? 0)}`)
  const bottom = [...rows].reverse().map((row) => `${xAxis.scale(row.date)},${yAxis.scale(row.bandLow ?? 0)}`)
  return <path d={`M${top.join(' L')} L${bottom.join(' L')} Z`} fill={props.fill} stroke="none" />
}

export function ExamChart({
  points,
  examDate,
  showPlan,
  palette,
  animate,
}: {
  points: ExamPoint[]
  examDate: string
  showPlan: boolean
  palette: SeriesPalette
  animate: boolean
}) {
  const { t: translate } = useI18n()
  const ink = inkOf(palette)
  const lastProjected = [...points].reverse().find((point) => point.projected != null)
  return (
    <ResponsiveContainer width="100%" height="100%">
      <ComposedChart data={points} margin={{ top: 28, right: 48, left: 0, bottom: 8 }}>
        <CartesianGrid stroke={ink} strokeOpacity={0.12} vertical={false} />
        <XAxis dataKey="date" tickFormatter={(value: string) => points.find((point) => point.date === value)?.label ?? value} tick={{ fill: ink, fontSize: 12 }} axisLine={{ stroke: ink }} tickLine={false} interval="preserveStartEnd" />
        <YAxis domain={[0, 100]} tick={{ fill: ink, fontSize: 12 }} axisLine={false} tickLine={false} width={40} tickFormatter={(value: number) => `${value}%`} />
        <Customized component={(chartProps: { xAxisMap?: Record<string, { scale: (value: string) => number }>; yAxisMap?: Record<string, { scale: (value: number) => number }> }) => <BandShape {...chartProps} data={points} fill={palette.band} />} />
        {showPlan ? (
          <Line type="linear" dataKey="required" stroke={ink} strokeWidth={1} strokeDasharray="4 3" dot={false} isAnimationActive={animate} animationDuration={300} connectNulls />
        ) : null}
        <Line type="monotone" dataKey="actual" stroke={palette.actual} strokeWidth={2} dot={false} isAnimationActive={animate} animationDuration={300} connectNulls={false} />
        <Line type="monotone" dataKey="projected" stroke={palette.actual} strokeWidth={2.5} strokeDasharray="2 4" dot={false} isAnimationActive={animate} animationDuration={300} connectNulls={false} />
        <ReferenceLine
          x={examDate}
          stroke={ink}
          strokeDasharray="4 4"
          label={(props: { viewBox?: { x?: number; y?: number } }) => (
            <text x={(props.viewBox?.x ?? 0) + 8} y={(props.viewBox?.y ?? 0) + 36} fill={ink} fontSize={12} fontFamily="Source Sans 3, sans-serif">
              {translate('performance.exam')}
            </text>
          )}
        />
        {lastProjected?.projected != null ? (
          <ReferenceLine
            x={lastProjected.date}
            stroke="transparent"
            label={{ value: `${Math.round(lastProjected.projected)}% ${translate('performance.est')}`, position: 'top', fill: ink, fontSize: 12 }}
          />
        ) : null}
      </ComposedChart>
    </ResponsiveContainer>
  )
}

export function legendFor(options: {
  kind: ChartKind
  compare: CompareMode
  actualLabel: string
  goalLabel: string
  previousLabel: string
  hasGoal: boolean
  hasPrevious: boolean
  slices: ChartSlice[]
  topics?: ChartTopic[]
}) {
  if (options.kind === 'donut') {
    return options.slices
      .filter((slice) => slice.value > 0)
      .map((slice, index) => ({ label: slice.label, swatch: PATTERN[index % 4] }))
  }
  if (options.topics && options.topics.length > 0) {
    const items: Array<{ label: string; swatch: string }> = options.topics.map((topic, index) => ({
      label: topic.name,
      swatch: PATTERN[index % 4],
    }))
    if (options.compare === 'previous') items.push({ label: t('performance.dotted', { label: options.previousLabel }), swatch: 'dotted' })
    if (options.compare === 'goal') items.push({ label: t('performance.noGoalMetric'), swatch: 'dashed' })
    return items
  }
  const items: Array<{ label: string; swatch: string }> = [{ label: options.actualLabel, swatch: 'solid' }]
  if (options.compare === 'goal') {
    items.push({ label: options.hasGoal ? options.goalLabel : t('performance.noGoalMetric'), swatch: 'dashed' })
  }
  if (options.compare === 'previous') {
    items.push({
      label: options.hasPrevious ? options.previousLabel : t('performance.noEarlierPeriod'),
      swatch: 'hatch',
    })
  }
  return items
}
