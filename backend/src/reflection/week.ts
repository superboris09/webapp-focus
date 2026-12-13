/**
 * Civil weeks run Monday to Sunday.
 * A week is named by its Monday, `YYYY-MM-DD`. That name does not depend on
 * a time zone. The time zone only decides which instants fall on those dates.
 *
 * The window is [Monday 00:00:00, next Monday 00:00:00) in the given IANA
 * zone. Daylight saving can make that span 167 or 169 hours. Midnight is
 * used because civil weeks do not start during a daylight-saving gap.
 */

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/
const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const
export const DAY_LABELS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const

export type CivilDate = { year: number; month: number; day: number }

export type ZonedParts = CivilDate & {
  hour: number
  minute: number
  second: number
  /** 0 Sunday … 6 Saturday, matching `Date#getUTCDay` for the local date. */
  weekday: number
}

export type WeekDay = { date: string; label: string }

export type WeekWindow = {
  weekStart: string
  weekEnd: string
  timeZone: string
  /** Inclusive UTC milliseconds of local Monday 00:00:00. */
  startMs: number
  /** Exclusive UTC milliseconds of the next local Monday 00:00:00. */
  endMs: number
  days: WeekDay[]
}

export function isValidTimeZone(timeZone: string): boolean {
  if (timeZone.length === 0 || timeZone.length > 120) return false
  if (timeZone.includes('\0')) return false
  try {
    Intl.DateTimeFormat('en-US', { timeZone }).format(0)
    return true
  } catch {
    return false
  }
}

export function parseCivilDate(value: string): CivilDate | null {
  const match = DATE_RE.exec(value)
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  if (!Number.isInteger(year) || year < 2000 || year > 2100) return null
  if (!Number.isInteger(month) || month < 1 || month > 12) return null
  if (!Number.isInteger(day) || day < 1 || day > daysInMonth(year, month)) return null
  return { year, month, day }
}

export function formatCivilDate(date: CivilDate): string {
  const month = String(date.month).padStart(2, '0')
  const day = String(date.day).padStart(2, '0')
  return `${date.year}-${month}-${day}`
}

export function isMondayDate(value: string): boolean {
  const date = parseCivilDate(value)
  if (!date) return false
  return new Date(Date.UTC(date.year, date.month - 1, date.day)).getUTCDay() === 1
}

export function addCivilDays(value: string, days: number): string | null {
  const date = parseCivilDate(value)
  if (!date || !Number.isInteger(days)) return null
  const shifted = new Date(Date.UTC(date.year, date.month - 1, date.day + days))
  const next = {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
  }
  if (next.year < 2000 || next.year > 2100) return null
  return formatCivilDate(next)
}

export function currentWeekStart(nowMs: number, timeZone: string): string | null {
  const iso = localDateIso(nowMs, timeZone)
  if (!iso) return null
  const date = parseCivilDate(iso)
  if (!date) return null
  const weekday = new Date(Date.UTC(date.year, date.month - 1, date.day)).getUTCDay()
  const fromMonday = weekday === 0 ? 6 : weekday - 1
  return addCivilDays(iso, -fromMonday)
}

export function weekWindow(weekStart: string, timeZone: string): WeekWindow | null {
  if (!isMondayDate(weekStart) || !isValidTimeZone(timeZone)) return null
  const start = parseCivilDate(weekStart)
  const weekEnd = addCivilDays(weekStart, 6)
  const nextStart = addCivilDays(weekStart, 7)
  const next = nextStart ? parseCivilDate(nextStart) : null
  if (!start || !weekEnd || !next) return null
  const startMs = zonedMidnightUtc(start, timeZone)
  const endMs = zonedMidnightUtc(next, timeZone)
  if (startMs === null || endMs === null || endMs <= startMs) return null
  const days: WeekDay[] = []
  for (let index = 0; index < 7; index += 1) {
    const date = addCivilDays(weekStart, index)
    const label = DAY_LABELS[index]
    if (!date || !label) return null
    days.push({ date, label })
  }
  return { weekStart, weekEnd, timeZone, startMs, endMs, days }
}

export function localDateIso(ms: number, timeZone: string): string | null {
  const parts = zonedParts(ms, timeZone)
  if (!parts) return null
  return formatCivilDate(parts)
}

export function zonedParts(ms: number, timeZone: string): ZonedParts | null {
  if (!Number.isFinite(ms) || !isValidTimeZone(timeZone)) return null
  let list: Intl.DateTimeFormatPart[]
  try {
    list = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      weekday: 'short',
    }).formatToParts(new Date(ms))
  } catch {
    return null
  }
  const bag = new Map<string, string>()
  for (const part of list) {
    if (part.type !== 'literal') bag.set(part.type, part.value)
  }
  const year = Number(bag.get('year'))
  const month = Number(bag.get('month'))
  const day = Number(bag.get('day'))
  let hour = Number(bag.get('hour'))
  const minute = Number(bag.get('minute'))
  const second = Number(bag.get('second'))
  if (hour === 24) hour = 0
  const weekday = WEEKDAY_SHORT.indexOf((bag.get('weekday') ?? '') as (typeof WEEKDAY_SHORT)[number])
  if (![year, month, day, hour, minute, second].every((value) => Number.isInteger(value))) return null
  if (weekday < 0) return null
  return { year, month, day, hour, minute, second, weekday }
}

export function instantInWeek(iso: string, week: WeekWindow): boolean {
  const ms = Date.parse(iso)
  if (Number.isNaN(ms)) return false
  return ms >= week.startMs && ms < week.endMs
}

/** Index 0 is Monday. Null when the instant is outside the civil week. */
export function dayIndexInWeek(iso: string, week: WeekWindow): number | null {
  const ms = Date.parse(iso)
  if (Number.isNaN(ms) || ms < week.startMs || ms >= week.endMs) return null
  const local = localDateIso(ms, week.timeZone)
  if (!local) return null
  const index = week.days.findIndex((day) => day.date === local)
  return index < 0 ? null : index
}

function zonedMidnightUtc(date: CivilDate, timeZone: string): number | null {
  const utc = zonedTimeToUtc(date.year, date.month, date.day, 0, 0, 0, timeZone)
  if (utc === null) return null
  const back = zonedParts(utc, timeZone)
  if (!back) return null
  if (back.year !== date.year || back.month !== date.month || back.day !== date.day) return null
  if (back.hour !== 0 || back.minute !== 0 || back.second !== 0) return null
  return utc
}

function zonedTimeToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
  timeZone: string,
): number | null {
  const guess = Date.UTC(year, month - 1, day, hour, minute, second)
  const first = guess - offsetAt(guess, timeZone)
  const secondPass = guess - offsetAt(first, timeZone)
  const third = guess - offsetAt(secondPass, timeZone)
  if (!Number.isFinite(third)) return null
  return third
}

function offsetAt(utcMs: number, timeZone: string): number {
  const parts = zonedParts(utcMs, timeZone)
  if (!parts) return 0
  const asUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second)
  return asUtc - utcMs
}

function daysInMonth(year: number, month: number): number {
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0
  const lengths = [0, 31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
  return lengths[month] ?? 0
}
