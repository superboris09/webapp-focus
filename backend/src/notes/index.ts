/**
 * Notes.
 *
 * Document bytes are files under backend/data/notes/{studentId}/{documentId}/.
 * Metadata goes through NoteRepository. The process default is the SQLite
 * `notes` table. The startup sweep keeps a folder when that repository still
 * has a live row, and deletes the rest.
 *
 * Uploads and previews are implemented. Topics, progress, study sessions, and
 * share links are not. `topicId` is stored when it is a UUID. Migration 0003
 * has no topics table, so the upload cannot check that the topic belongs to
 * the student.
 */

import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import type { NoteRepository } from './repository'
import { openNotesService } from './service'

export const NOTES_ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../data/notes')

export function createNotes(repository: NoteRepository, rootDir = NOTES_ROOT) {
  const service = openNotesService({ rootDir, repository })
  return {
    name: 'notes' as const,
    implemented: true as const,
    uploadDocuments: service.upload,
    getDocument: service.getDocument,
    deleteDocument: service.deleteDocument,
    prepare: service.prepare,
    whenIdle: service.whenIdle,
  }
}

export { openNotesService } from './service'
export { MemoryNoteRepository } from './repository'
export type { NoteRepository } from './repository'
export type { NoteDocument, DocumentView, UploadFileError } from './domain'
