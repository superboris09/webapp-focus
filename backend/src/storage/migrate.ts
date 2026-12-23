import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import type { ForeignKeyControl, SqlDatabase } from './sql.js'

const MIGRATION_FILE = /^(\d{4}_[a-z0-9_]+)\.sql$/

/**
 * Apply numbered SQL files that are not yet recorded in `schema_migrations`.
 * Each file runs in its own transaction, together with the row that records it.
 * Running again, once every file is recorded, does not execute those files.
 * Returns the versions applied by this call, in order.
 */
export function migrate(db: SqlDatabase, directory: string): string[] {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL
    )
  `)

  const applied = new Set(
    db.all('SELECT version FROM schema_migrations').map((row) => {
      const version = row.version
      if (typeof version !== 'string') throw new Error('schema_migrations.version is not text')
      return version
    }),
  )

  const files = readdirSync(directory)
    .map((name) => {
      const match = MIGRATION_FILE.exec(name)
      return match?.[1] ? { version: match[1], name } : null
    })
    .filter((file): file is { version: string; name: string } => file !== null)
    .sort((left, right) => (left.version < right.version ? -1 : left.version > right.version ? 1 : 0))

  const ran: string[] = []
  for (const file of files) {
    if (applied.has(file.version)) continue
    const sql = readFileSync(join(directory, file.name), 'utf8')
    const appliedAt = new Date().toISOString()
    const apply = () => {
      db.transaction(() => {
        db.exec(sql)
        db.run('INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)', [file.version, appliedAt])
      })
    }
    // Table rebuilds need foreign keys suspended. SQLite ignores that pragma
    // inside a transaction, so the adapter turns them off around the apply.
    if (hasForeignKeyControl(db)) db.withForeignKeysDisabled(apply)
    else apply()
    ran.push(file.version)
  }
  return ran
}

function hasForeignKeyControl(db: SqlDatabase): db is SqlDatabase & ForeignKeyControl {
  return typeof (db as unknown as ForeignKeyControl).withForeignKeysDisabled === 'function'
}
