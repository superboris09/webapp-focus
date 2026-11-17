import { existsSync, readFileSync, renameSync } from 'node:fs'

import { parseLegacyFocusSessionDocument } from '../planning/legacy-file.js'
import type { FocusSessionRepository } from '../planning/repository.js'
import type { ForeignKeyControl } from './sql.js'

export type FocusSessionImportResult = {
  imported: number
  renamed: boolean
}

/**
 * Load `focus-sessions.json` when the file exists and `focus_sessions` is empty.
 * The file is then renamed to the same path plus `.imported`. A later call does
 * not insert those rows again. Rows whose student id has no account are kept:
 * foreign keys are off only for this write, because those ids were never stored
 * while accounts lived in memory. The connection turns foreign keys back on
 * before this function returns.
 */
export function importLegacyFocusSessions(
  repo: FocusSessionRepository,
  database: ForeignKeyControl,
  filePath: string,
): FocusSessionImportResult {
  if (!existsSync(filePath)) return { imported: 0, renamed: false }
  if (repo.count() > 0) return { imported: 0, renamed: false }

  const rows = parseLegacyFocusSessionDocument(readFileSync(filePath, 'utf8'))
  const archived = `${filePath}.imported`
  if (existsSync(archived)) {
    throw new Error(`refusing to replace existing import archive ${archived}`)
  }

  database.withForeignKeysDisabled(() => {
    repo.transaction(() => {
      for (const row of rows) repo.upsert(row)
    })
  })
  renameSync(filePath, archived)
  return { imported: rows.length, renamed: true }
}
