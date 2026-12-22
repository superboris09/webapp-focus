import type { AnkiPackagePreview } from './mobile/port/anki/package'
import { inspectApkg, readAnkiCollection } from './mobile/port/anki/package'
import { unzipApkg } from './mobile/port/anki/zip'
import { imageFileKind, storageNameFor } from './mobile/images'
import { encodeBase64 } from './mobile/base64'
import type { BackupMedia } from './mobile/model'
import { t } from '../i18n/translate'

/** Web replacement for Expo's temporary SQLite database: isolated, memory-only and closed. */
export async function inspectAnkiFile(bytes: Uint8Array): Promise<AnkiPackagePreview> {
  const { collection, media } = inspectApkg(unzipApkg(bytes))
  const [{ default: initSqlJs }, { default: wasmUrl }] = await Promise.all([import('sql.js'), import('sql.js/dist/sql-wasm.wasm?url')])
  const SQL = await initSqlJs({ locateFile: () => wasmUrl }), db = new SQL.Database(collection)
  db.run('PRAGMA query_only = ON')
  function all(sql: string, params: (string | number | null)[]) {
    if (!/^SELECT\b/i.test(sql.trim())) throw new Error(t('flashcards.anki.readOnly'))
    const statement = db.prepare(sql, params)
    try { const rows: Record<string, unknown>[] = []; while (statement.step()) rows.push(statement.getAsObject()); return rows }
    finally { statement.free() }
  }
  try { return await readAnkiCollection({ get: async (sql, ...params) => all(sql, params)[0] ?? null, all: async (sql, ...params) => all(sql, params) }, media) }
  finally { db.close() }
}
export function ankiMedia(preview: AnkiPackagePreview): BackupMedia[] {
  return [...preview.media].map(([name, file], index) => {
    const kind = imageFileKind(file.bytes)!
    return { id: index + 1, originalName: name, mimeType: kind.mimeType, storageName: storageNameFor(file.bytes, kind.extension), dataBase64: encodeBase64(file.bytes) }
  })
}
