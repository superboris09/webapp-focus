export type SqlValue = string | number | bigint | null

export type SqlRow = Readonly<Record<string, SqlValue>>

/**
 * The database port repositories talk to.
 * Queries use `?` placeholders. A later Postgres adapter can rewrite those
 * to `$1` style parameters. This interface has no SQLite pragmas.
 */
export interface SqlDatabase {
  exec(sql: string): void
  all(sql: string, params?: readonly SqlValue[]): SqlRow[]
  get(sql: string, params?: readonly SqlValue[]): SqlRow | undefined
  run(sql: string, params?: readonly SqlValue[]): { changes: number }
  transaction<T>(fn: () => T): T
  close(): void
}

/**
 * Suspend foreign keys for a single legacy import. Only the SQLite adapter
 * implements this. Callers must not be inside a transaction: SQLite ignores
 * the pragma change while a transaction is open.
 */
export interface ForeignKeyControl {
  withForeignKeysDisabled<T>(fn: () => T): T
}
