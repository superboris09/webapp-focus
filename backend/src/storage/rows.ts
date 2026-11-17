import type { SqlRow, SqlValue } from './sql.js'

export function requiredText(row: SqlRow, column: string): string {
  const value = row[column]
  if (typeof value !== 'string') throw new Error(`expected text in ${column}`)
  return value
}

export function optionalText(row: SqlRow, column: string): string | null {
  const value = row[column]
  if (value === null) return null
  if (value === undefined) throw new Error(`expected text in ${column}`)
  if (typeof value !== 'string') throw new Error(`expected text in ${column}`)
  return value
}

export function requiredInteger(row: SqlRow, column: string): number {
  const value = integerValue(row[column], column)
  if (value === null) throw new Error(`expected integer in ${column}`)
  return value
}

export function optionalInteger(row: SqlRow, column: string): number | null {
  return integerValue(row[column], column)
}

function integerValue(value: SqlValue | undefined, column: string): number | null {
  if (value === undefined) throw new Error(`expected integer in ${column}`)
  if (value === null) return null
  if (typeof value === 'bigint') {
    const number = Number(value)
    if (!Number.isSafeInteger(number)) throw new Error(`integer out of range in ${column}`)
    return number
  }
  if (typeof value !== 'number' || !Number.isInteger(value)) throw new Error(`expected integer in ${column}`)
  return value
}
