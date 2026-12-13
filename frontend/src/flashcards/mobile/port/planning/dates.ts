import { localDayBounds } from '../../learning/day'

const DAY_MS = 24 * 60 * 60 * 1000

export function parseGermanDate(value: string): Date | null {
  const match = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(value.trim())

  if (!match) {
    return null
  }

  const day = Number(match[1])
  const month = Number(match[2])
  const year = Number(match[3])

  if (year < 2000 || year > 2100) {
    return null
  }

  const date = new Date(year, month - 1, day)

  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    return null
  }

  return date
}

export function formatGermanDate(timestamp: number): string {
  const date = new Date(timestamp)
  const day = String(date.getDate()).padStart(2, '0')
  const month = String(date.getMonth() + 1).padStart(2, '0')

  return `${day}.${month}.${date.getFullYear()}`
}

export function calendarDaysBetween(from: Date, toMs: number): number {
  const start = localDayBounds(from).start
  const end = localDayBounds(new Date(toMs)).start

  return Math.round((end - start) / DAY_MS)
}

export function countStudyDays(from: Date, untilMs: number, weekdays: readonly number[]): number {
  const start = localDayBounds(from).start
  const end = localDayBounds(new Date(untilMs)).start

  if (end < start) {
    return 0
  }

  const selected = new Set(weekdays)

  if (selected.size === 0) {
    return 0
  }

  const cursor = new Date(start)
  let count = 0

  for (let guard = 0; guard < 20000 && cursor.getTime() <= end; guard += 1) {
    if (selected.has(cursor.getDay())) {
      count += 1
    }

    cursor.setDate(cursor.getDate() + 1)
  }

  return count
}
