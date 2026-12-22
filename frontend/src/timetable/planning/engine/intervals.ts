import type { MinuteInterval } from './types'
import { t } from '../../../i18n/translate'

export function toMinutes(time: string): number {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new Error(t('timetable.engine.invalidLocalTime'))
  return Number(time.slice(0, 2)) * 60 + Number(time.slice(3))
}
export function toTime(minute: number): string {
  if (!Number.isInteger(minute) || minute < 0 || minute > 1439) throw new Error(t('timetable.engine.timeOutside'))
  return `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`
}
export function duration(interval: MinuteInterval): number { return interval.end - interval.start }
export function overlaps(a: MinuteInterval, b: MinuteInterval): boolean { return a.start < b.end && b.start < a.end }
function checked(interval: MinuteInterval): MinuteInterval {
  if (!Number.isFinite(interval.start) || !Number.isFinite(interval.end) || interval.start >= interval.end) throw new Error(t('timetable.engine.invalidInterval'))
  return { ...interval }
}
/** Half-open intervals; adjacency forms continuous availability without double-counting. */
export function mergeIntervals(intervals: readonly MinuteInterval[]): MinuteInterval[] {
  const sorted = intervals.map(checked).sort((a, b) => a.start - b.start || a.end - b.end)
  const result: MinuteInterval[] = []
  for (const interval of sorted) {
    const last = result.at(-1)
    if (last && interval.start <= last.end) last.end = Math.max(last.end, interval.end)
    else result.push(interval)
  }
  return result
}
export function intersectIntervals(a: readonly MinuteInterval[], b: readonly MinuteInterval[]): MinuteInterval[] {
  const result: MinuteInterval[] = []
  for (const left of mergeIntervals(a)) for (const right of mergeIntervals(b)) {
    const start = Math.max(left.start, right.start)
    const end = Math.min(left.end, right.end)
    if (start < end) result.push({ start, end })
  }
  return mergeIntervals(result)
}
export function subtractIntervals(available: readonly MinuteInterval[], blocked: readonly MinuteInterval[]): MinuteInterval[] {
  let result = mergeIntervals(available)
  for (const barrier of mergeIntervals(blocked)) result = result.flatMap(interval => {
    if (!overlaps(interval, barrier)) return [interval]
    const parts: MinuteInterval[] = []
    if (interval.start < barrier.start) parts.push({ start: interval.start, end: barrier.start })
    if (interval.end > barrier.end) parts.push({ start: barrier.end, end: interval.end })
    return parts
  })
  return result
}
export function totalMinutes(intervals: readonly MinuteInterval[]): number { return mergeIntervals(intervals).reduce((sum, interval) => sum + duration(interval), 0) }
export function contains(intervals: readonly MinuteInterval[], candidate: MinuteInterval): boolean {
  return mergeIntervals(intervals).some(interval => candidate.start >= interval.start && candidate.end <= interval.end)
}
