import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'

import { UniqueConstraintError } from './errors'
import type { ForeignKeyControl, SqlDatabase, SqlRow, SqlValue } from './sql'

const BUSY_TIMEOUT_MS = 5000

type NativeValue = null | number | bigint | string | NodeJS.ArrayBufferView

type NativeStatement = {
  all(...params: NativeValue[]): SqlRow[]
  get(...params: NativeValue[]): SqlRow | undefined
  run(...params: NativeValue[]): { changes: number | bigint }
  close?: () => void
}

type NativeDatabase = {
  exec(sql: string): void
  prepare(sql: string): NativeStatement
  close(): void
}

type SqliteModule = {
  DatabaseSync?: new (path: string) => NativeDatabase
  Database?: new (path: string) => NativeDatabase
}

/**
 * Synchronous SQLite connection. Foreign keys, WAL, and the busy timeout are
 * set here and nowhere else. Repositories never call a PRAGMA.
 */
export class SqliteDatabase implements SqlDatabase, ForeignKeyControl {
  private readonly native: NativeDatabase
  private readonly statements = new Map<string, NativeStatement>()
  private depth = 0

  constructor(filename: string) {
    if (filename !== ':memory:') mkdirSync(dirname(filename), { recursive: true })
    this.native = openNative(filename)
    this.native.exec('PRAGMA foreign_keys = ON')
    this.native.exec(`PRAGMA busy_timeout = ${BUSY_TIMEOUT_MS}`)
    this.native.exec('PRAGMA journal_mode = WAL')
  }

  exec(sql: string): void {
    try {
      this.native.exec(sql)
    } catch (error) {
      rethrow(error)
    }
  }

  all(sql: string, params: readonly SqlValue[] = []): SqlRow[] {
    try {
      return this.statement(sql).all(...params)
    } catch (error) {
      rethrow(error)
    }
  }

  get(sql: string, params: readonly SqlValue[] = []): SqlRow | undefined {
    try {
      return this.statement(sql).get(...params)
    } catch (error) {
      rethrow(error)
    }
  }

  run(sql: string, params: readonly SqlValue[] = []): { changes: number } {
    try {
      const result = this.statement(sql).run(...params)
      const changes = typeof result.changes === 'bigint' ? Number(result.changes) : result.changes
      return { changes }
    } catch (error) {
      rethrow(error)
    }
  }

  transaction<T>(fn: () => T): T {
    if (this.depth > 0) return fn()
    this.exec('BEGIN IMMEDIATE')
    this.depth += 1
    try {
      const value = fn()
      this.exec('COMMIT')
      return value
    } catch (error) {
      try {
        this.native.exec('ROLLBACK')
      } catch {
        // Keep the error that caused the rollback.
      }
      throw error
    } finally {
      this.depth -= 1
    }
  }

  withForeignKeysDisabled<T>(fn: () => T): T {
    if (this.depth !== 0) {
      throw new Error('Foreign keys cannot be toggled inside a transaction.')
    }
    this.native.exec('PRAGMA foreign_keys = OFF')
    try {
      return fn()
    } finally {
      this.native.exec('PRAGMA foreign_keys = ON')
    }
  }

  close(): void {
    for (const statement of this.statements.values()) statement.close?.()
    this.statements.clear()
    this.native.close()
  }

  private statement(sql: string): NativeStatement {
    const cached = this.statements.get(sql)
    if (cached) return cached
    const prepared = this.native.prepare(sql)
    this.statements.set(sql, prepared)
    return prepared
  }
}

export function openSqliteDatabase(filename: string): SqliteDatabase {
  return new SqliteDatabase(filename)
}

function openNative(filename: string): NativeDatabase {
  let sqlite: SqliteModule
  try {
    const require = createRequire(import.meta.url)
    sqlite = require('node:sqlite') as SqliteModule
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)
    throw new Error(
      `node:sqlite is unavailable (${detail}). Use Node.js >= 22.5. Versions before 22.13.0, and 23.0.0 through 23.3.x, also need --experimental-sqlite. The npm scripts add that flag when this Node version requires it.`,
    )
  }
  const Ctor = sqlite.DatabaseSync ?? sqlite.Database
  if (!Ctor) {
    throw new Error('node:sqlite does not export DatabaseSync or Database.')
  }
  return new Ctor(filename)
}

function rethrow(error: unknown): never {
  if (error instanceof UniqueConstraintError) throw error
  if (error instanceof Error) {
    const constraint = /UNIQUE constraint failed: (\S+)/.exec(error.message)?.[1]
    if (constraint) throw new UniqueConstraintError(constraint)
  }
  throw error
}
