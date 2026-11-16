import type { ISODate } from './types'

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/

export interface CivilDate {
  year: number
  month: number
  day: number
}

function isLeap(year: number) {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0
}

function daysInMonth(year: number, month: number) {
  const lengths = [0, 31, isLeap(year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
  return lengths[month] ?? 0
}

/** Parse a real calendar day. Throws RangeError. Does not use the clock. */
export function parseISODate(value: string): CivilDate {
  const match = ISO.exec(value)
  if (!match) throw new RangeError(`Invalid date: ${value}`)
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) {
    throw new RangeError(`Invalid date: ${value}`)
  }
  return { year, month, day }
}

/** Integer Julian day number (Fliegel–Van Flandern). Calendar arithmetic only. */
function julianDay(year: number, month: number, day: number) {
  const a = Math.floor((14 - month) / 12)
  const y = year + 4800 - a
  const m = month + 12 * a - 3
  return (
    day +
    Math.floor((153 * m + 2) / 5) +
    365 * y +
    Math.floor(y / 4) -
    Math.floor(y / 100) +
    Math.floor(y / 400) -
    32045
  )
}

function formatJulian(jd: number): ISODate {
  const a = jd + 32044
  const b = Math.floor((4 * a + 3) / 146097)
  const c = a - Math.floor((146097 * b) / 4)
  const d = Math.floor((4 * c + 3) / 1461)
  const e = c - Math.floor((1461 * d) / 4)
  const m = Math.floor((5 * e + 2) / 153)
  const day = e - Math.floor((153 * m + 2) / 5) + 1
  const month = m + 3 - 12 * Math.floor(m / 10)
  const year = 100 * b + d - 4800 + Math.floor(m / 10)
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

/** Calendar days from `a` to `b` (b − a). Both dates are UTC-parsed as calendar days. */
export function daysBetween(a: ISODate, b: ISODate) {
  const left = parseISODate(a)
  const right = parseISODate(b)
  return julianDay(right.year, right.month, right.day) - julianDay(left.year, left.month, left.day)
}

export function addDays(iso: ISODate, days: number): ISODate {
  const { year, month, day } = parseISODate(iso)
  return formatJulian(julianDay(year, month, day) + days)
}

/** Inclusive. Empty when `end` is before `start`. */
export function eachDate(start: ISODate, end: ISODate): ISODate[] {
  const span = daysBetween(start, end)
  if (span < 0) return []
  const dates: ISODate[] = []
  for (let i = 0; i <= span; i += 1) dates.push(addDays(start, i))
  return dates
}

/** 0 = Monday … 6 = Sunday. 2026-11-16 is a Monday. */
export function weekdayIndex(iso: ISODate) {
  const delta = daysBetween('2026-11-16', iso)
  return ((delta % 7) + 7) % 7
}

export function mondayOf(iso: ISODate) {
  return addDays(iso, -weekdayIndex(iso))
}

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

export function weekdayName(iso: ISODate) {
  return WEEKDAYS[weekdayIndex(iso)]
}

export function shortDate(iso: ISODate) {
  const { day, month } = parseISODate(iso)
  return `${day} ${MONTHS[month - 1]}`
}
