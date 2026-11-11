/**
 * Notes.
 *
 * Document bytes are files under backend/data/notes/{studentId}/{documentId}/.
 * Metadata goes through NoteRepository. The process-local memory repository is
 * the stand-in until a database is chosen. Accounts stay in memory too. On
 * startup the orphan sweep therefore deletes every notes folder. That is
 * intentional until a persistent repository keeps the rows.
 *
 * Uploads and previews are implemented. Topics, progress, study sessions, and
 * share links are not.
 */

import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { openNotesService, type NotesService } from './service'

export const NOTES_ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../data/notes')

const notesService: NotesService = openNotesService({ rootDir: NOTES_ROOT })

export const notes = {
  name: 'notes',
  implemented: true,
  uploadDocuments: notesService.upload,
  getDocument: notesService.getDocument,
  deleteDocument: notesService.deleteDocument,
  prepare: notesService.prepare,
  whenIdle: notesService.whenIdle,
} as const

export { openNotesService } from './service'
export { MemoryNoteRepository } from './repository'
export type { NoteRepository } from './repository'
export type { NoteDocument, DocumentView, UploadFileError } from './domain'
