import { fileURLToPath } from 'node:url'

import { defaultSqlitePath } from './paths.js'

export type DatabaseConfig = {
  driver: 'sqlite'
  filename: string
}

/**
 * `DB_DRIVER` defaults to `sqlite`. Any other value fails until that driver exists.
 * `SQLITE_PATH` wins over `DATABASE_URL`. A relative path is resolved by SQLite
 * from the process working directory. The default file does not depend on cwd.
 */
export function readDatabaseConfig(
  env: NodeJS.ProcessEnv,
  fallbackFilename = defaultSqlitePath,
): DatabaseConfig {
  const requested = env.DB_DRIVER?.trim() ?? ''
  const driver = requested.length > 0 ? requested : 'sqlite'
  if (driver !== 'sqlite') {
    throw new Error(`DB_DRIVER=${driver} is not implemented. The only supported driver is sqlite.`)
  }

  const sqlitePath = env.SQLITE_PATH?.trim() ?? ''
  const databaseUrl = env.DATABASE_URL?.trim() ?? ''
  let filename = fallbackFilename
  if (sqlitePath.length > 0) filename = sqlitePath
  else if (databaseUrl.length > 0) filename = filenameFromDatabaseUrl(databaseUrl)
  if (filename.length === 0) throw new Error('The sqlite database path is empty.')
  return { driver: 'sqlite', filename }
}

function filenameFromDatabaseUrl(value: string): string {
  if (!/^[a-z][a-z0-9+.-]*:/i.test(value)) return value
  if (value.startsWith('file:')) return fileURLToPath(value)

  let url: URL
  try {
    url = new URL(value)
  } catch {
    throw new Error(`DATABASE_URL is not a sqlite file path or sqlite: URL (${value}).`)
  }
  if (url.protocol !== 'sqlite:') {
    throw new Error(
      `DATABASE_URL uses the ${url.protocol} scheme. DB_DRIVER=sqlite accepts a filesystem path or a sqlite: URL.`,
    )
  }
  if (url.hostname.length > 0) {
    throw new Error('DATABASE_URL must not include a host. Use sqlite:///absolute/path or a filesystem path.')
  }
  const filename = decodeURIComponent(url.pathname)
  if (filename.length === 0 || filename === '/') {
    throw new Error('DATABASE_URL does not include a sqlite file path.')
  }
  return filename
}
