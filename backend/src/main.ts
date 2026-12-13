import { createApp } from './app.js'
import { readTrustProxyHops } from './http/client-address.js'
import { warnIfProductionOmitsTrustProxy } from './http/request-security.js'
import { startHttpServer } from './http/server.js'
import { SqliteFocusSessionRepository } from './planning/sqlite-repository.js'
import { readDatabaseConfig } from './storage/config.js'
import { importLegacyFocusSessions } from './storage/import-focus-sessions.js'
import { migrate } from './storage/migrate.js'
import { legacyFocusSessionsPath, migrationsDirectory } from './storage/paths.js'
import { openSqliteDatabase } from './storage/sqlite.js'

const host = process.env.HOST ?? '127.0.0.1'
const port = Number(process.env.PORT ?? 3001)

async function main(): Promise<void> {
  warnIfProductionOmitsTrustProxy(process.env)
  const trustProxyHops = readTrustProxyHops(process.env)
  const config = readDatabaseConfig(process.env)
  const db = openSqliteDatabase(config.filename)
  migrate(db, migrationsDirectory)
  const imported = importLegacyFocusSessions(
    new SqliteFocusSessionRepository(db),
    db,
    legacyFocusSessionsPath,
  )
  if (imported.imported > 0) {
    console.log(`imported ${imported.imported} focus session${imported.imported === 1 ? '' : 's'}`)
  }

  const application = createApp(db)
  // Probe preview tools. A first start after integration must not delete existing note files.
  // Operators may explicitly enable the orphan sweep once database/file ownership is verified.
  await application.notes.prepare({ ...process.env, NOTES_ORPHAN_SWEEP: process.env.NOTES_ORPHAN_SWEEP ?? '0' })

  const server = startHttpServer(application, { trustProxyHops })
  server.on('error', (error) => {
    console.error(error)
    process.exit(1)
  })
  server.listen(port, host, () => {
    console.log(`listening on http://${host}:${port}`)
  })

  const shutdown = () => {
    server.close(() => {
      db.close()
      process.exit(0)
    })
  }
  process.on('SIGINT', shutdown)
  process.on('SIGTERM', shutdown)
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
