import type { MinuteInterval } from './types'
import { isCalendarDate } from '../../learning-blocks/calendar'
import { mergeIntervals, overlaps, toMinutes } from './intervals'

/** No host timezone or implicit clock. Ambiguous/nonexistent local minutes are deliberately excluded. */
export function createPlanningClock(timeZone: string, planningInstant: string) {
  const format = new Intl.DateTimeFormat('en-GB', { timeZone, calendar: 'iso8601', numberingSystem: 'latn',
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', era: 'short', hourCycle: 'h23' })
  const offsetFormat = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', hourCycle: 'h23', timeZoneName: 'longOffset' })
  function localParts(instant: number) {
    const parts = Object.fromEntries(format.formatToParts(instant).map(part => [part.type, part.value]))
    const year = parts.era === 'BC' ? 1 - Number(parts.year) : Number(parts.year)
    return { year, month: Number(parts.month), day: Number(parts.day), hour: Number(parts.hour), minute: Number(parts.minute), second: Number(parts.second) }
  }
  function offsetAt(instant: number): number {
    const match = offsetFormat.format(instant).match(/GMT(?:([+-])(\d{2}):(\d{2})(?::(\d{2}))?)?/)
    if (!match) throw new Error('Der Zeitzonenoffset konnte nicht bestimmt werden.')
    return match[1] ? (match[1] === '-' ? -1 : 1) * (Number(match[2]) * 3600 + Number(match[3]) * 60 + Number(match[4] ?? 0)) * 1000 : 0
  }
  const instant = Date.parse(planningInstant)
  const now = localParts(instant)
  const today = `${String(now.year).padStart(4, '0')}-${String(now.month).padStart(2, '0')}-${String(now.day).padStart(2, '0')}`
  if (!isCalendarDate(today)) throw new Error('Der Planungszeitpunkt liegt außerhalb des unterstützten Kalenderbereichs.')
  const earliestMinute = now.hour * 60 + now.minute + (now.second > 0 || instant % 1000 !== 0 ? 1 : 0)
  const cache = new Map<string, { nominal: number; offsets: number[]; realizations: number[][] }>()

  function day(date: string) {
    const cached = cache.get(date)
    if (cached) return cached
    if (!isCalendarDate(date)) throw new Error('Ungültiger Kalendertag.')
    const nominal = Date.parse(`${date}T00:00:00Z`)
    const offsets = new Set<number>()
    // Sample a broad neighborhood, covering even historical whole-day timezone jumps.
    for (let hour = -48; hour <= 48; hour += 6) {
      const sample = nominal + hour * 3600000
      offsets.add(offsetAt(sample))
    }
    const offsetList = [...offsets].sort((a, b) => a - b)
    const realizations = Array.from({ length: 1440 }, (_, minute) => offsetList.flatMap(offset => {
      const candidate = nominal + minute * 60000 - offset
      return offsetAt(candidate) === offset ? [candidate] : []
    }).sort((a, b) => a - b))
    const result = { nominal, offsets: offsetList, realizations }
    cache.set(date, result)
    return result
  }

  function safeWindows(date: string, blockedInstants: readonly MinuteInterval[] = []): MinuteInterval[] {
    const { realizations } = day(date)
    const result: MinuteInterval[] = []
    let barrierIndex = 0
    for (let minute = 0; minute < 1439; minute++) {
      const starts = realizations[minute]
      const ends = realizations[minute + 1]
      if (starts.length !== 1 || ends.length !== 1 || ends[0] - starts[0] !== 60000) continue
      while (barrierIndex < blockedInstants.length && blockedInstants[barrierIndex].end <= starts[0]) barrierIndex++
      if (blockedInstants[barrierIndex] && overlaps({ start: starts[0], end: ends[0] }, blockedInstants[barrierIndex])) continue
      const last = result.at(-1)
      if (last?.end === minute) last.end++
      else result.push({ start: minute, end: minute + 1 })
    }
    return result
  }

  function instantRange(date: string, startTime: string, endTime: string): MinuteInterval {
    const data = day(date)
    const start = toMinutes(startTime)
    const end = toMinutes(endTime)
    // Existing appointments may lie in a DST gap/overlap: protect the envelope of all interpretations.
    const starts = data.realizations[start].length ? data.realizations[start] : data.offsets.map(offset => data.nominal + start * 60000 - offset)
    const ends = data.realizations[end].length ? data.realizations[end] : data.offsets.map(offset => data.nominal + end * 60000 - offset)
    return { start: Math.min(...starts), end: Math.max(...ends) }
  }

  function learningBarriers(blocks: readonly { date: string; startTime: string; endTime: string }[], breakMinutes: number): MinuteInterval[] {
    return mergeIntervals(blocks.map(block => {
      const range = instantRange(block.date, block.startTime, block.endTime)
      return { start: range.start - breakMinutes * 60000, end: range.end + breakMinutes * 60000 }
    }))
  }
  return { today, earliestMinute, safeWindows, instantRange, learningBarriers }
}
export type PlanningClock = ReturnType<typeof createPlanningClock>
